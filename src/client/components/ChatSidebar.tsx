import { MessageSquare, Plus, Trash2, X } from 'lucide-react';
import type { ChatConversation } from '../types';

interface Props {
  conversations: ChatConversation[];
  activeId: string | null;
  open: boolean;
  onClose: () => void;
  onNewChat: () => void;
  onSelectChat: (id: string) => void;
  onDeleteChat: (id: string) => void;
}

function formatRelative(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Yesterday';
  return `${days}d ago`;
}

export function ChatSidebar({
  conversations,
  activeId,
  open,
  onClose,
  onNewChat,
  onSelectChat,
  onDeleteChat,
}: Props) {
  if (!open) return null;

  return (
    <aside className="w-60 shrink-0 bg-white rounded-2xl border border-stone-200/80 shadow-sm flex flex-col overflow-hidden h-full">
      <div className="p-3 border-b border-stone-100 flex items-center gap-2">
        <button
          type="button"
          onClick={onNewChat}
          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          New chat
        </button>
        <button
          type="button"
          onClick={onClose}
          title="Hide chat history"
          className="p-2 rounded-xl text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-3 pt-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
        Past chats
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-1">
        {conversations.length === 0 ? (
          <div className="text-center py-8 px-3 text-stone-400">
            <MessageSquare className="w-6 h-6 mx-auto mb-1.5 opacity-40" />
            <p className="text-[11px]">Your past chats will appear here.</p>
          </div>
        ) : (
          conversations.map((conv) => {
            const isActive = conv.id === activeId;
            return (
              <div
                key={conv.id}
                className={`group flex items-center gap-1.5 rounded-xl px-2.5 py-2 transition cursor-pointer ${
                  isActive
                    ? 'bg-orange-50 text-orange-900 border border-orange-200/80'
                    : 'hover:bg-stone-100/80 text-stone-700 border border-transparent'
                }`}
                onClick={() => onSelectChat(conv.id)}
              >
                <MessageSquare
                  className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-orange-600' : 'text-stone-400'}`}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium truncate">{conv.title}</p>
                  <p className="text-[10px] text-stone-400">{formatRelative(conv.updated_at)}</p>
                </div>
                <button
                  type="button"
                  title="Delete chat"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteChat(conv.id);
                  }}
                  className="p-1 rounded-lg opacity-0 group-hover:opacity-100 text-stone-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
