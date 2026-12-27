import crypto from 'node:crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  AddToCartInput,
  CITY_VALUES,
  EvalTokenRequestSchema,
  ForgotPasswordSchema,
  GetMenuInput,
  LoginRequestSchema,
  PlaceOrderInput,
  PreviewOrderInput,
  ResetPasswordSchema,
  SearchRestaurantsInput,
  SignupRequestSchema,
  UpdateCartItemInput,
  UpdateProfileSchema,
  VerifyEmailOtpSchema,
  type ChatMessage,
  type ToolCallTrace,
} from '../shared/schemas.js';
import {
  authenticateUser,
  createEmailOtp,
  createEvalUser,
  createUser,
  deleteSession,
  getUserByEmail,
  markEmailVerified,
  requireAuth,
  setUserPassword,
  updateUserProfile,
  verifyEmailOtp,
  type AuthedRequest,
} from './auth.js';
import { sendOtpEmail } from './email.js';
import {
  addToCart,
  cancelOrder,
  clearCart,
  CommerceError,
  getContextualSuggestions,
  getMenu,
  getUserPreferences,
  listOrders,
  placeOrder,
  previewOrder,
  removeFromCart,
  searchRestaurants,
  trackOrder,
  updateCartItem,
  viewCart,
} from './commerce.js';
import { getDb } from './db.js';
import { runGenieTurn } from './agent.js';
import { config } from './config.js';

export const apiRouter = Router();

function sendError(res: Response, err: unknown): void {
  if (err instanceof CommerceError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: err.issues.map((i) => i.message).join('; ') || 'Validation failed',
      code: 'VALIDATION_ERROR',
      issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
    return;
  }
  console.error('[API] Error:', err);
  res.status(500).json({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
}

interface ConversationRow {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
  updated_at: string;
  message_count?: number;
}

function makeChatTitle(message: string): string {
  const cleaned = message.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New chat';
  return cleaned.length > 42 ? `${cleaned.slice(0, 42).trim()}…` : cleaned;
}

function listConversations(userId: string) {
  const rows = getDb()
    .prepare(
      `SELECT c.id, c.user_id, c.title, c.created_at, c.updated_at,
              COUNT(m.id) AS message_count
       FROM conversations c
       LEFT JOIN chat_messages m ON m.conversation_id = c.id
       WHERE c.user_id = ?
       GROUP BY c.id
       ORDER BY c.updated_at DESC
       LIMIT 50`,
    )
    .all(userId) as unknown as ConversationRow[];
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    message_count: Number(r.message_count ?? 0),
    created_at: r.created_at,
    updated_at: r.updated_at,
  }));
}

function createConversation(userId: string, title = 'New chat') {
  const id = `conv_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();
  getDb()
    .prepare(
      'INSERT INTO conversations (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    )
    .run(id, userId, title, now, now);
  return { id, title, message_count: 0, created_at: now, updated_at: now };
}

function getConversationForUser(userId: string, conversationId: string): ConversationRow | null {
  const row = getDb()
    .prepare('SELECT id, user_id, title, created_at, updated_at FROM conversations WHERE id = ? AND user_id = ?')
    .get(conversationId, userId) as ConversationRow | undefined;
  return row ?? null;
}

function getChatHistory(userId: string, conversationId?: string): ChatMessage[] {
  const db = getDb();
  const rows = (
    conversationId
      ? db
          .prepare(
            'SELECT id, role, content, tool_trace_json, created_at FROM chat_messages WHERE user_id = ? AND conversation_id = ? ORDER BY created_at ASC',
          )
          .all(userId, conversationId)
      : db
          .prepare(
            'SELECT id, role, content, tool_trace_json, created_at FROM chat_messages WHERE user_id = ? ORDER BY created_at ASC',
          )
          .all(userId)
  ) as unknown as Array<{
    id: string;
    role: 'user' | 'assistant';
    content: string;
    tool_trace_json: string;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    role: r.role,
    content: r.content,
    tool_trace: JSON.parse(r.tool_trace_json || '[]') as ToolCallTrace[],
    created_at: r.created_at,
  }));
}

function saveChatMessage(
  userId: string,
  conversationId: string,
  role: 'user' | 'assistant',
  content: string,
  toolTrace: ToolCallTrace[] = [],
): ChatMessage {
  const id = `msg_${crypto.randomBytes(6).toString('hex')}`;
  const createdAt = new Date().toISOString();
  const db = getDb();
  db.prepare(
    'INSERT INTO chat_messages (id, user_id, conversation_id, role, content, tool_trace_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, userId, conversationId, role, content, JSON.stringify(toolTrace), createdAt);
  db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ? AND user_id = ?').run(
    createdAt,
    conversationId,
    userId,
  );
  return { id, role, content, tool_trace: toolTrace, created_at: createdAt };
}

/** Health endpoint */
apiRouter.get('/health', (_req, res) => {
  const db = getDb();
  const rCount = (db.prepare('SELECT COUNT(*) AS c FROM restaurants').get() as { c: number }).c;
  const dCount = (db.prepare('SELECT COUNT(*) AS c FROM dishes').get() as { c: number }).c;
  res.json({
    ok: true,
    service: 'twiggy-genie',
    restaurants: rCount,
    dishes: dCount,
    cities: CITY_VALUES,
    llm_configured: Boolean(config.geminiApiKey),
    llm_model: config.geminiModel,
    high_value_threshold: config.highValueThreshold,
  });
});

/**
 * REQUIRED AUTOMATED-TEST CONTRACT:
 * POST /api/eval/token
 * Body: { diet: "veg" | "jain" | "eggetarian" | "nonveg", allergens: [...], city: "...", budget: 500 }
 * Creates a fresh isolated user and returns { token: "..." } usable as the MCP bearer token.
 */
apiRouter.post('/eval/token', (req, res) => {
  try {
    const input = EvalTokenRequestSchema.parse(req.body ?? {});
    const { token, user } = createEvalUser(input);
    res.status(201).json({
      token,
      user_id: user.id,
      profile: {
        diet: user.diet,
        allergens: user.allergens,
        city: user.city,
        budget: user.budget,
        address: user.address,
      },
    });
  } catch (err) {
    sendError(res, err);
  }
});

/** Auth routes (M1 + Email OTP + Forgot Password) */
apiRouter.post('/auth/signup', async (req, res) => {
  try {
    const input = SignupRequestSchema.parse(req.body ?? {});
    const existing = getDb()
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(input.email.toLowerCase());
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.', code: 'EMAIL_TAKEN' });
      return;
    }
    const { user, token } = createUser({ ...input, emailVerified: false });
    const { otp, expiresAt } = createEmailOtp(user.id, user.email, 'verify_email');
    const mail = await sendOtpEmail({ to: user.email, otp, purpose: 'verify_email' });

    res.status(201).json({
      token,
      user,
      verification_required: true,
      otp_expires_at: expiresAt,
      otp_delivery: mail.delivery,
      ...(mail.dev_otp ? { dev_otp: mail.dev_otp } : {}),
    });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/auth/send-verification-otp', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.user!;
    const { otp, expiresAt } = createEmailOtp(user.id, user.email, 'verify_email');
    const mail = await sendOtpEmail({ to: user.email, otp, purpose: 'verify_email' });
    res.json({
      ok: true,
      otp_expires_at: expiresAt,
      otp_delivery: mail.delivery,
      ...(mail.dev_otp ? { dev_otp: mail.dev_otp } : {}),
    });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/auth/verify-email', (req, res) => {
  try {
    const input = VerifyEmailOtpSchema.parse(req.body ?? {});
    const check = verifyEmailOtp(input.email, input.otp, 'verify_email');
    if (!check.ok) {
      res.status(400).json({ error: check.error, code: check.code });
      return;
    }
    const user = markEmailVerified(check.userId);
    res.json({ ok: true, user });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/auth/forgot-password', async (req, res) => {
  try {
    const input = ForgotPasswordSchema.parse(req.body ?? {});
    const user = getUserByEmail(input.email);
    if (!user) {
      // Generic message avoids user enumeration
      res.json({
        ok: true,
        message: 'If an account exists for that email, a 6-digit reset OTP has been generated.',
      });
      return;
    }
    const { otp, expiresAt } = createEmailOtp(user.id, user.email, 'reset_password');
    const mail = await sendOtpEmail({ to: user.email, otp, purpose: 'reset_password' });
    res.json({
      ok: true,
      message: 'A 6-digit reset OTP has been generated.',
      otp_expires_at: expiresAt,
      otp_delivery: mail.delivery,
      ...(mail.dev_otp ? { dev_otp: mail.dev_otp } : {}),
    });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/auth/reset-password', (req, res) => {
  try {
    const input = ResetPasswordSchema.parse(req.body ?? {});
    const check = verifyEmailOtp(input.email, input.otp, 'reset_password');
    if (!check.ok) {
      res.status(400).json({ error: check.error, code: check.code });
      return;
    }
    setUserPassword(check.userId, input.new_password);
    res.json({ ok: true, message: 'Password updated successfully. Please log in with your new password.' });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/auth/login', (req, res) => {
  try {
    const input = LoginRequestSchema.parse(req.body ?? {});
    const result = authenticateUser(input.email, input.password);
    if (!result) {
      res.status(401).json({ error: 'Invalid email or password.', code: 'INVALID_CREDENTIALS' });
      return;
    }
    res.json(result);
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  if (req.token) deleteSession(req.token);
  res.json({ ok: true });
});

/** Profile routes */
apiRouter.get('/profile', requireAuth, (req: AuthedRequest, res) => {
  res.json({
    user: req.user,
    preferences: getUserPreferences(req.user!),
  });
});

apiRouter.patch('/profile', requireAuth, (req: AuthedRequest, res) => {
  try {
    const updates = UpdateProfileSchema.parse(req.body ?? {});
    const user = updateUserProfile(req.user!.id, updates);
    res.json({ user });
  } catch (err) {
    sendError(res, err);
  }
});

/** Contextual suggestions (Bonus: time-of-day picks) */
apiRouter.get('/suggestions', requireAuth, (req: AuthedRequest, res) => {
  const rawHour = req.query.hour;
  const hour = rawHour !== undefined ? Number(rawHour) : undefined;
  const suggestions = getContextualSuggestions(
    req.user!,
    Number.isFinite(hour) ? hour : undefined,
  );
  res.json(suggestions);
});

/** Commerce API routes (M2) */
apiRouter.get('/restaurants', requireAuth, (req: AuthedRequest, res) => {
  try {
    const parsed = SearchRestaurantsInput.parse({
      query: req.query.query || undefined,
      city: req.query.city || undefined,
      cuisine: req.query.cuisine || undefined,
      diet: req.query.diet || undefined,
      max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
      min_rating: req.query.min_rating ? Number(req.query.min_rating) : undefined,
      max_eta_minutes: req.query.max_eta_minutes ? Number(req.query.max_eta_minutes) : undefined,
      min_spice_level: req.query.min_spice_level !== undefined ? Number(req.query.min_spice_level) : undefined,
      max_spice_level: req.query.max_spice_level !== undefined ? Number(req.query.max_spice_level) : undefined,
      include_closed: req.query.include_closed === 'false' ? false : true,
      limit: req.query.limit ? Number(req.query.limit) : 10,
    });
    res.json({ restaurants: searchRestaurants(req.user!, parsed) });
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.get('/restaurants/:id/menu', requireAuth, (req: AuthedRequest, res) => {
  try {
    const parsed = GetMenuInput.parse({
      restaurant_id: req.params.id,
      query: req.query.query || undefined,
      max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
      min_spice_level: req.query.min_spice_level !== undefined ? Number(req.query.min_spice_level) : undefined,
      max_spice_level: req.query.max_spice_level !== undefined ? Number(req.query.max_spice_level) : undefined,
      only_allowed: req.query.only_allowed === 'true',
    });
    res.json(getMenu(req.user!, parsed));
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.get('/cart', requireAuth, (req: AuthedRequest, res) => {
  res.json(viewCart(req.user!));
});

apiRouter.post('/cart/items', requireAuth, (req: AuthedRequest, res) => {
  try {
    const parsed = AddToCartInput.parse(req.body ?? {});
    res.json(addToCart(req.user!, parsed.dish_id, parsed.quantity));
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.patch('/cart/items/:dishId', requireAuth, (req: AuthedRequest, res) => {
  try {
    const parsed = UpdateCartItemInput.parse({
      dish_id: req.params.dishId,
      quantity: req.body?.quantity,
    });
    res.json(updateCartItem(req.user!, parsed.dish_id, parsed.quantity));
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.delete('/cart/items/:dishId', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json(removeFromCart(req.user!, String(req.params.dishId)));
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.delete('/cart', requireAuth, (req: AuthedRequest, res) => {
  res.json(clearCart(req.user!));
});

apiRouter.post('/orders/preview', requireAuth, (req: AuthedRequest, res) => {
  try {
    const parsed = PreviewOrderInput.parse(req.body ?? {});
    res.json(previewOrder(req.user!, { acknowledgeHighValue: parsed.acknowledge_high_value }));
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/orders', requireAuth, (req: AuthedRequest, res) => {
  try {
    const parsed = PlaceOrderInput.parse(req.body ?? {});
    res.status(201).json(
      placeOrder(req.user!, parsed.confirmation_id, {
        highValueConfirmed: parsed.high_value_confirmed,
      }),
    );
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.get('/orders', requireAuth, (req: AuthedRequest, res) => {
  res.json({ orders: listOrders(req.user!) });
});

apiRouter.get('/orders/:id', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json(trackOrder(req.user!, String(req.params.id)));
  } catch (err) {
    sendError(res, err);
  }
});

apiRouter.post('/orders/:id/cancel', requireAuth, (req: AuthedRequest, res) => {
  try {
    res.json(cancelOrder(req.user!, String(req.params.id)));
  } catch (err) {
    sendError(res, err);
  }
});

/** G3: Live order tracking pushed over SSE */
apiRouter.get('/orders/:id/stream', requireAuth, (req: AuthedRequest, res) => {
  const orderId = String(req.params.id);
  try {
    const initial = trackOrder(req.user!, orderId);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const emit = (payload: unknown) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    emit(initial);
    if (initial.status === 'DELIVERED' || initial.status === 'CANCELLED') {
      res.end();
      return;
    }

    let lastStatus: string = initial.status;
    const timer = setInterval(() => {
      try {
        const latest = trackOrder(req.user!, orderId);
        if (latest.status !== lastStatus) {
          lastStatus = latest.status;
          emit(latest);
        }
        if (latest.status === 'DELIVERED' || latest.status === 'CANCELLED') {
          clearInterval(timer);
          res.end();
        }
      } catch {
        clearInterval(timer);
        res.end();
      }
    }, 2000);

    req.on('close', () => clearInterval(timer));
  } catch (err) {
    sendError(res, err);
  }
});

/** Past chat conversations (ChatGPT-style history list) */
apiRouter.get('/chats', requireAuth, (req: AuthedRequest, res) => {
  res.json({ conversations: listConversations(req.user!.id) });
});

apiRouter.post('/chats', requireAuth, (req: AuthedRequest, res) => {
  const title = typeof req.body?.title === 'string' && req.body.title.trim()
    ? makeChatTitle(req.body.title)
    : 'New chat';
  res.status(201).json({ conversation: createConversation(req.user!.id, title) });
});

apiRouter.get('/chats/:id/messages', requireAuth, (req: AuthedRequest, res) => {
  const convId = String(req.params.id);
  const conv = getConversationForUser(req.user!.id, convId);
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.', code: 'CONVERSATION_NOT_FOUND' });
    return;
  }
  res.json({
    conversation: {
      id: conv.id,
      title: conv.title,
      created_at: conv.created_at,
      updated_at: conv.updated_at,
    },
    messages: getChatHistory(req.user!.id, convId),
  });
});

apiRouter.delete('/chats/:id', requireAuth, (req: AuthedRequest, res) => {
  const convId = String(req.params.id);
  const conv = getConversationForUser(req.user!.id, convId);
  if (!conv) {
    res.status(404).json({ error: 'Conversation not found.', code: 'CONVERSATION_NOT_FOUND' });
    return;
  }
  const db = getDb();
  db.prepare('DELETE FROM chat_messages WHERE user_id = ? AND conversation_id = ?').run(req.user!.id, convId);
  db.prepare('DELETE FROM conversations WHERE user_id = ? AND id = ?').run(req.user!.id, convId);
  res.json({ ok: true });
});

/** Chat history & streaming Genie agent (M4 + G1) */
apiRouter.get('/chat/history', requireAuth, (req: AuthedRequest, res) => {
  const convId = typeof req.query.conversation_id === 'string' ? req.query.conversation_id : undefined;
  res.json({ messages: getChatHistory(req.user!.id, convId) });
});

apiRouter.delete('/chat/history', requireAuth, (req: AuthedRequest, res) => {
  const convId = typeof req.query.conversation_id === 'string' ? req.query.conversation_id : undefined;
  const db = getDb();
  if (convId) {
    db.prepare('DELETE FROM chat_messages WHERE user_id = ? AND conversation_id = ?').run(req.user!.id, convId);
    db.prepare("UPDATE conversations SET title = 'New chat', updated_at = ? WHERE user_id = ? AND id = ?").run(
      new Date().toISOString(),
      req.user!.id,
      convId,
    );
  } else {
    db.prepare('DELETE FROM chat_messages WHERE user_id = ?').run(req.user!.id);
    db.prepare('DELETE FROM conversations WHERE user_id = ?').run(req.user!.id);
  }
  res.json({ ok: true });
});

apiRouter.post('/chat', requireAuth, async (req: AuthedRequest, res) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message) {
    res.status(400).json({ error: 'Message cannot be empty.' });
    return;
  }

  const user = req.user!;
  const requestedConvId = typeof req.body?.conversation_id === 'string' ? req.body.conversation_id.trim() : '';
  let conv = requestedConvId ? getConversationForUser(user.id, requestedConvId) : null;
  if (!conv) {
    const created = createConversation(user.id, makeChatTitle(message));
    conv = { id: created.id, user_id: user.id, title: created.title, created_at: created.created_at, updated_at: created.updated_at };
  } else if (conv.title === 'New chat') {
    const nextTitle = makeChatTitle(message);
    getDb().prepare('UPDATE conversations SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
      nextTitle,
      new Date().toISOString(),
      conv.id,
      user.id,
    );
    conv = { ...conv, title: nextTitle };
  }

  const history = getChatHistory(user.id, conv.id);
  saveChatMessage(user.id, conv.id, 'user', message);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('conversation', {
    id: conv.id,
    title: conv.title,
    created_at: conv.created_at,
    updated_at: new Date().toISOString(),
  });

  try {
    const result = await runGenieTurn(user, history, message, {
      onToolStart: (name, args) => sendEvent('tool_start', { name, args }),
      onToolResult: (trace) => sendEvent('tool_result', trace),
      onToken: (chunk) => sendEvent('token', { chunk }),
    });

    const saved = saveChatMessage(user.id, conv.id, 'assistant', result.reply, result.tool_trace);
    sendEvent('cart', viewCart(user));
    sendEvent('orders', { orders: listOrders(user).slice(0, 10) });
    sendEvent('done', {
      conversation_id: conv.id,
      message: saved,
      latency_ms: result.latency_ms,
      input_tokens: result.input_tokens,
      output_tokens: result.output_tokens,
      estimated_cost_usd: result.estimated_cost_usd,
      model: result.model,
    });
    res.end();
  } catch (err) {
    console.error('[Chat] Error:', err);
    sendEvent('error', {
      message: err instanceof Error ? err.message : 'Something went wrong while running Genie.',
    });
    res.end();
  }
});
