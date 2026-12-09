'use client';

import { useEffect, useRef, useState } from 'react';
import {
  MessageCircle,
  Send,
  X,
  Hash,
  User as UserIcon,
  ChevronLeft,
  Plus,
  UserPlus,
  Search,
  Users,
  Copy,
  Check,
  Reply,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useChat, type ChatMessage } from '@/lib/chat';
import { useAuth } from '@/lib/auth';
import { initials } from '@/lib/utils';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

export function ChatWidget() {
  const { session } = useAuth();
  const {
    rooms,
    totalUnread,
    activeRoomId,
    messages,
    loading,
    open,
    setOpen,
    setActiveRoom,
    sendMessage,
    reactToMessage,
    editMessage,
    deleteMessage,
    typingUsers,
    colleagues,
    loadColleagues,
    createConversation,
    addRoomMembers,
  } = useChat();

  const [input, setInput] = useState('');
  const [showRoomList, setShowRoomList] = useState(true);
  const [composeMode, setComposeMode] = useState<'new' | 'members' | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [roomName, setRoomName] = useState('');
  const [peopleSearch, setPeopleSearch] = useState('');
  const [chatError, setChatError] = useState('');
  const [savingChat, setSavingChat] = useState(false);
  const [showMessageSearch, setShowMessageSearch] = useState(false);
  const [messageSearch, setMessageSearch] = useState('');
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [messagePendingDelete, setMessagePendingDelete] = useState<ChatMessage | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const activeRoom = rooms.find((r) => r.id === activeRoomId);
  const availableColleagues = colleagues
    .filter((person) => !activeRoom?.members.some((member) => member.id === person.id))
    .filter((person) => person.name.toLocaleLowerCase().includes(peopleSearch.trim().toLocaleLowerCase()));
  const uniqueMessages = Array.from(new Map(messages.map((m) => [m.id, m])).values());
  const messageBeingEdited = editingMessageId
    ? uniqueMessages.find((message) => message.id === editingMessageId)
    : null;
  const visibleMessages = uniqueMessages.filter((message) =>
    `${message.content} ${message.senderName}`.toLocaleLowerCase().includes(messageSearch.trim().toLocaleLowerCase()),
  );

  async function copyMessage(messageId: string, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMessageId(messageId);
      window.setTimeout(() => setCopiedMessageId((current) => current === messageId ? null : current), 1500);
    } catch {
      setChatError('Không thể sao chép tin nhắn trong trình duyệt này.');
    }
  }

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open]);

  async function handleSend() {
    const content = input.trim();
    if (!content) return;
    try {
      if (editingMessageId) {
        await editMessage(editingMessageId, content);
        setEditingMessageId(null);
      } else {
        await sendMessage(content, replyingTo?.id);
        setReplyingTo(null);
      }
      setInput('');
      setChatError('');
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Không thể lưu tin nhắn.');
    }
  }

  async function handleReaction(messageId: string, emoji: string) {
    try {
      await reactToMessage(messageId, emoji);
      setChatError('');
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Không thể thêm cảm xúc.');
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  async function openComposer(mode: 'new' | 'members') {
    setChatError('');
    setSelectedIds([]);
    setPeopleSearch('');
    setRoomName('');
    setComposeMode(mode);
    try {
      await loadColleagues();
    } catch {
      setChatError('Không tải được danh sách nhân viên. Vui lòng thử lại.');
    }
  }

  async function startGroup() {
    if (!roomName.trim() || selectedIds.length === 0) return;
    setSavingChat(true);
    setChatError('');
    try {
      await createConversation({ type: 'group', name: roomName.trim(), memberIds: selectedIds });
      setComposeMode(null);
      setShowRoomList(false);
    } catch {
      setChatError('Chưa tạo được phòng. Hãy kiểm tra tên phòng và thành viên đã chọn.');
    } finally {
      setSavingChat(false);
    }
  }

  async function startDirect(personId: string) {
    setSavingChat(true);
    setChatError('');
    try {
      await createConversation({ type: 'dm', memberIds: [personId] });
      setComposeMode(null);
      setShowRoomList(false);
    } catch {
      setChatError('Chưa mở được cuộc trò chuyện. Vui lòng thử lại.');
    } finally {
      setSavingChat(false);
    }
  }

  async function addSelectedMembers() {
    if (!activeRoom || selectedIds.length === 0) return;
    setSavingChat(true);
    setChatError('');
    try {
      await addRoomMembers(activeRoom.id, selectedIds);
      setComposeMode(null);
    } catch {
      setChatError('Chưa thêm được thành viên. Vui lòng thử lại.');
    } finally {
      setSavingChat(false);
    }
  }

  if (!session) return null;

  // ─── Bubble chưa mở ─────────────────────────────────────
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-6 right-6 z-50 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 active:scale-95"
        aria-label="Mở chat"
      >
        <MessageCircle size={24} />
        {totalUnread > 0 && (
          <span className="absolute -right-1 -top-1 flex size-6 items-center justify-center rounded-full bg-destructive text-xs font-bold text-white ring-2 ring-background">
            {totalUnread > 9 ? '9+' : totalUnread}
          </span>
        )}
      </button>
    );
  }

  // ─── Panel mở ───────────────────────────────────────────
  return (
    <div className="fixed bottom-6 right-6 z-50 flex h-[600px] w-[400px] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-border bg-primary/5 px-4 py-3">
        <div className="flex items-center gap-2">
          {!showRoomList && activeRoom && (
            <button
              type="button"
              onClick={() => setShowRoomList(true)}
              className="rounded-md p-1 text-muted-foreground hover:bg-accent"
              aria-label="Quay lại danh sách"
            >
              <ChevronLeft size={16} />
            </button>
          )}
          <div className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <MessageCircle size={16} />
          </div>
          <div>
            <p className="text-sm font-semibold">
              {showRoomList ? 'Chat nội bộ' : activeRoom?.name || 'Chat'}
            </p>
            <p className="text-[10px] text-muted-foreground">
              {showRoomList
                ? `${rooms.length} phòng`
                : `${activeRoom?.memberCount || 0} thành viên`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {showRoomList && !composeMode && (
            <button type="button" onClick={() => openComposer('new')} className="rounded-md p-1.5 text-primary hover:bg-accent" aria-label="Tạo cuộc trò chuyện mới" title="Tạo cuộc trò chuyện mới">
              <Plus size={17} />
            </button>
          )}
          {!showRoomList && activeRoom?.type === 'group' && !composeMode && (
            <button type="button" onClick={() => openComposer('members')} className="rounded-md p-1.5 text-primary hover:bg-accent" aria-label="Thêm nhân viên vào phòng" title="Thêm nhân viên">
              <UserPlus size={16} />
            </button>
          )}
          {!showRoomList && activeRoom && !composeMode && (
            <button type="button" onClick={() => { setShowMessageSearch((visible) => !visible); setMessageSearch(''); }} className="rounded-md p-1.5 text-primary hover:bg-accent" aria-label="Tìm tin nhắn trong phòng" title="Tìm tin nhắn"><Search size={16} /></button>
          )}
          <button type="button" onClick={() => setOpen(false)} className="rounded-md p-1.5 text-muted-foreground hover:bg-accent" aria-label="Đóng chat">
            <X size={16} />
          </button>
        </div>
      </header>

      {/* Body */}
      {composeMode ? (
        <ConversationComposer
          mode={composeMode}
          colleagues={availableColleagues}
          selectedIds={selectedIds}
          roomName={roomName}
          search={peopleSearch}
          error={chatError}
          saving={savingChat}
          onBack={() => setComposeMode(null)}
          onRoomNameChange={setRoomName}
          onSearchChange={setPeopleSearch}
          onToggle={(id) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])}
          onDirect={startDirect}
          onSubmit={composeMode === 'new' ? startGroup : addSelectedMembers}
        />
      ) : showRoomList ? (
        <RoomList onPick={(roomId) => {
          setActiveRoom(roomId);
          setShowRoomList(false);
        }} />
      ) : (
        <>
          {/* Messages */}
          <div className="subtle-scrollbar flex-1 overflow-y-auto bg-muted/20 px-4 py-3">
            {showMessageSearch && <div className="sticky top-0 z-10 mb-3 flex items-center gap-2 rounded-lg border border-border bg-card p-2 shadow-sm"><Search size={14} className="text-muted-foreground" /><input autoFocus value={messageSearch} onChange={(event) => setMessageSearch(event.target.value)} placeholder="Tìm trong 50 tin nhắn gần nhất..." className="min-w-0 flex-1 bg-transparent text-xs outline-none" aria-label="Tìm tin nhắn" /><button type="button" onClick={() => { setMessageSearch(''); setShowMessageSearch(false); }} className="text-xs text-muted-foreground hover:text-foreground">Đóng</button></div>}
            {loading && (
              <p className="py-8 text-center text-xs text-muted-foreground">Đang tải…</p>
            )}

            {!loading && visibleMessages.length === 0 && (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                <div className="flex size-12 items-center justify-center rounded-full bg-primary/10">
                  <MessageCircle size={22} className="text-primary" />
                </div>
                <p className="text-xs font-medium">{messageSearch ? 'Không tìm thấy tin nhắn phù hợp' : 'Chưa có tin nhắn'}</p>
                <p className="text-[10px] text-muted-foreground">
                  Hãy bắt đầu cuộc trò chuyện
                </p>
              </div>
            )}

            {visibleMessages.map((m, idx) => {
              const isMine = m.senderId === session.user.sub;
              const prev = visibleMessages[idx - 1];
              const showAvatar = !prev || prev.senderId !== m.senderId;

              return (
                <div
                  key={m.id}
                  className={`flex gap-2 ${isMine ? 'justify-end' : 'justify-start'} ${
                    showAvatar ? 'mt-3' : 'mt-0.5'
                  }`}
                >
                  {!isMine && (
                    <div className="w-7 shrink-0">
                      {showAvatar && (
                        <div className="flex size-7 items-center justify-center rounded-full bg-primary/15 text-[10px] font-semibold text-primary">
                          {initials(m.senderName)}
                        </div>
                      )}
                    </div>
                  )}

                  <div className={`max-w-[80%] ${isMine ? 'items-end' : 'items-start'} flex flex-col`}>
                    {showAvatar && !isMine && (
                      <p className="mb-1 px-1 text-[10px] font-medium text-muted-foreground">
                        {m.senderName}
                      </p>
                    )}

                    <div
                      className={`group relative rounded-2xl px-3 py-2 text-sm ${
                        isMine
                          ? 'rounded-br-sm bg-primary text-primary-foreground'
                          : 'rounded-bl-sm bg-card shadow-sm'
                      }`}
                    >
                      {/* Reply quote */}
                      {m.replyTo && (
                        <div
                          className={`mb-1.5 border-l-2 pl-2 text-[11px] ${
                            isMine
                              ? 'border-primary-foreground/40 text-primary-foreground/80'
                              : 'border-primary/40 text-muted-foreground'
                          }`}
                        >
                          <p className="font-semibold">{m.replyTo.senderName}</p>
                          <p className="line-clamp-1">{m.replyTo.content}</p>
                        </div>
                      )}

                      <p className="whitespace-pre-wrap break-words">{m.content}</p>
                      <button type="button" aria-label="Sao chép tin nhắn" title="Sao chép tin nhắn" onClick={() => void copyMessage(m.id, m.content)} className={`absolute -top-2 ${isMine ? '-left-7' : '-right-7'} rounded border border-border bg-card p-1 text-muted-foreground opacity-0 shadow-sm transition-opacity hover:text-foreground group-hover:opacity-100`}>
                        {copiedMessageId === m.id ? <Check size={12} /> : <Copy size={12} />}
                      </button>

                      {/* Reactions */}
                      {Object.keys(m.reactions).length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {Object.entries(m.reactions).map(([emoji, data]) => (
                            <span
                              key={emoji}
                              className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] ${
                                isMine
                                  ? 'bg-primary-foreground/20'
                                  : 'bg-muted'
                              }`}
                            >
                              {emoji} {data.count}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Edit indicator */}
                      {m.editedAt && (
                        <span className={`ml-2 text-[9px] ${isMine ? 'text-primary-foreground/60' : 'text-muted-foreground'}`}>
                          (đã sửa)
                        </span>
                      )}
                    </div>

                    <div className={`mt-1 flex flex-wrap items-center gap-1 text-[10px] ${isMine ? 'justify-end' : 'justify-start'}`}>
                      <button type="button" title="Trả lời tin nhắn" aria-label="Trả lời tin nhắn" onClick={() => { setReplyingTo(m); setEditingMessageId(null); setInput(''); inputRef.current?.focus(); }} className="rounded px-1.5 py-1 text-muted-foreground hover:bg-accent hover:text-foreground"><Reply size={12} /></button>
                      {['👍', '❤️', '🎉'].map((emoji) => <button key={emoji} type="button" aria-label={`Thả cảm xúc ${emoji}`} onClick={() => void handleReaction(m.id, emoji)} className="rounded px-1 py-0.5 hover:bg-accent">{emoji}</button>)}
                      {isMine && Date.now() - new Date(m.createdAt).getTime() <= 5 * 60 * 1000 && <button type="button" title="Sửa tin nhắn" aria-label="Sửa tin nhắn" onClick={() => { setEditingMessageId(m.id); setReplyingTo(null); setInput(m.content); inputRef.current?.focus(); }} className="rounded px-1.5 py-1 text-muted-foreground hover:bg-accent hover:text-foreground"><Pencil size={11} /></button>}
                      {(isMine || session.user.role === 'admin') && <button type="button" title="Xóa tin nhắn" aria-label="Xóa tin nhắn" onClick={() => setMessagePendingDelete(m)} className="rounded px-1.5 py-1 text-muted-foreground hover:bg-red-50 hover:text-red-600"><Trash2 size={11} /></button>}
                    </div>

                    <p className={`mt-0.5 px-1 text-[9px] text-muted-foreground ${isMine ? 'text-right' : ''}`}>
                      {formatTime(m.createdAt)}
                    </p>
                  </div>
                </div>
              );
            })}

            {/* Typing indicator */}
            {typingUsers.size > 0 && (
              <div className="mt-3 flex items-center gap-2">
                <div className="flex size-7 items-center justify-center rounded-full bg-muted">
                  <span className="text-[10px]">...</span>
                </div>
                <p className="text-[10px] italic text-muted-foreground">
                  {Array.from(typingUsers.values()).join(', ')} đang gõ…
                </p>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div className="border-t border-border bg-card px-3 py-2.5">
            {(replyingTo || editingMessageId) && <div className="mb-2 flex items-start justify-between gap-2 rounded-md border-l-2 border-primary bg-primary/5 px-2 py-1.5 text-[11px]"><span className="min-w-0"><strong>{editingMessageId ? 'Đang sửa tin nhắn' : `Trả lời ${replyingTo?.senderName}`}</strong>{editingMessageId ? <><span className="mt-0.5 block text-muted-foreground">Nội dung đã gửi:</span><span className="mt-0.5 block max-h-16 overflow-y-auto whitespace-pre-wrap break-words rounded bg-background/70 p-1.5 text-foreground">{messageBeingEdited?.content || 'Không tìm thấy nội dung gốc'}</span><span className="mt-0.5 block text-muted-foreground">Chỉ có thể sửa trong 5 phút sau khi gửi.</span></> : <span className="mt-0.5 block truncate text-muted-foreground">{replyingTo?.content}</span>}</span><button type="button" aria-label="Hủy trả lời hoặc sửa" onClick={() => { setReplyingTo(null); setEditingMessageId(null); setInput(''); }} className="text-muted-foreground hover:text-foreground">×</button></div>}
            {chatError && <p role="alert" className="mb-2 text-xs text-destructive">{chatError}</p>}
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={editingMessageId ? 'Chỉnh sửa tin nhắn…' : 'Nhập tin nhắn… (Enter để gửi)'}
                rows={1}
                className="max-h-24 min-h-[38px] flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40"
              />
              <button
                type="button"
                onClick={handleSend}
                disabled={!input.trim()}
                className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-40"
                aria-label={editingMessageId ? 'Lưu chỉnh sửa' : 'Gửi'}
              >
                {editingMessageId ? <><Check size={16} /><span className="sr-only">Lưu thay đổi</span></> : <Send size={16} />}
              </button>
            </div>
          </div>
        </>
      )}
      <ConfirmDialog
        isOpen={!!messagePendingDelete}
        onClose={() => setMessagePendingDelete(null)}
        onConfirm={async () => {
          if (!messagePendingDelete) return;
          try {
            await deleteMessage(messagePendingDelete.id);
            setMessagePendingDelete(null);
            setChatError('');
          } catch (error) {
            setChatError(error instanceof Error ? error.message : 'Không thể xóa tin nhắn.');
            throw error;
          }
        }}
        title="Xóa tin nhắn"
        description="Tin nhắn sẽ bị ẩn khỏi cuộc trò chuyện. Bạn muốn tiếp tục?"
        confirmLabel="Xóa tin nhắn"
      />
    </div>
  );
}

function ConversationComposer({
  mode,
  colleagues,
  selectedIds,
  roomName,
  search,
  error,
  saving,
  onBack,
  onRoomNameChange,
  onSearchChange,
  onToggle,
  onDirect,
  onSubmit,
}: {
  mode: 'new' | 'members';
  colleagues: Array<{ id: string; name: string; role: string }>;
  selectedIds: string[];
  roomName: string;
  search: string;
  error: string;
  saving: boolean;
  onBack: () => void;
  onRoomNameChange: (value: string) => void;
  onSearchChange: (value: string) => void;
  onToggle: (id: string) => void;
  onDirect: (id: string) => void;
  onSubmit: () => void;
}) {
  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <button type="button" onClick={onBack} className="rounded p-1 text-muted-foreground hover:bg-accent" aria-label="Quay lại"><ChevronLeft size={16} /></button>
        <Users size={16} className="text-primary" />
        <p className="text-sm font-semibold">{mode === 'new' ? 'Cuộc trò chuyện mới' : 'Thêm thành viên'}</p>
      </div>
      {mode === 'new' && (
        <div className="px-3 pt-3">
          <label className="mb-1 block text-xs font-medium">Tên phòng nhóm</label>
          <input value={roomName} onChange={(event) => onRoomNameChange(event.target.value)} maxLength={80} placeholder="Ví dụ: Nhóm kinh doanh" className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary/40" />
        </div>
      )}
      <div className="relative px-3 py-3">
        <Search size={15} className="absolute left-6 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder="Tìm nhân viên cùng công ty" className="h-9 w-full rounded-lg border border-input bg-background pl-8 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/40" />
      </div>
      <div className="subtle-scrollbar min-h-0 flex-1 overflow-y-auto px-2">
        {colleagues.length === 0 ? <p className="p-4 text-center text-xs text-muted-foreground">Không có nhân viên phù hợp.</p> : colleagues.map((person) => (
          <div key={person.id} className="flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-accent/50">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{initials(person.name)}</div>
            <button type="button" onClick={() => onToggle(person.id)} disabled={saving} className="min-w-0 flex-1 text-left">
              <span className="block truncate text-sm font-medium">{person.name}</span>
              <span className="block truncate text-[10px] text-muted-foreground">{person.role}</span>
            </button>
            {mode === 'new' && <button type="button" onClick={() => onDirect(person.id)} disabled={saving} className="rounded-md px-2 py-1 text-xs font-medium text-primary hover:bg-primary/10">Nhắn tin</button>}
            <input type="checkbox" aria-label={`Chọn ${person.name}`} checked={selectedIds.includes(person.id)} onChange={() => onToggle(person.id)} className="size-4 accent-primary" />
          </div>
        ))}
      </div>
      {error && <p role="alert" className="px-3 py-2 text-xs text-destructive">{error}</p>}
      {(mode === 'members' || selectedIds.length > 0) && (
        <div className="border-t border-border p-3">
          {mode === 'new' && <p className="mb-2 text-[11px] text-muted-foreground">Đã chọn {selectedIds.length} nhân viên cho nhóm</p>}
          <button type="button" onClick={onSubmit} disabled={saving || selectedIds.length === 0 || (mode === 'new' && !roomName.trim())} className="h-9 w-full rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? 'Đang xử lý…' : mode === 'new' ? 'Tạo nhóm chat' : `Thêm ${selectedIds.length} thành viên`}
          </button>
        </div>
      )}
    </section>
  );
}

// ═══════════════════════════════════════════════════════════
// RoomList
// ═══════════════════════════════════════════════════════════

function RoomList({ onPick }: { onPick: (roomId: string) => void }) {
  const { rooms } = useChat();
  const [query, setQuery] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const filteredRooms = rooms.filter((room) => {
    if (unreadOnly && room.unreadCount === 0) return false;
    const searchable = `${room.name || ''} ${room.lastMessage?.content || ''} ${room.lastMessage?.senderName || ''}`;
    return searchable.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  });

  if (rooms.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <p className="text-center text-xs text-muted-foreground">
          Chưa có phòng chat nào
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border p-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-input bg-background px-2"><Search size={13} className="shrink-0 text-muted-foreground" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm phòng hoặc tin nhắn gần nhất" className="h-8 min-w-0 flex-1 bg-transparent text-xs outline-none" aria-label="Tìm phòng chat" /></div>
        <button type="button" aria-pressed={unreadOnly} onClick={() => setUnreadOnly((value) => !value)} className={`h-8 rounded-md border px-2 text-[11px] font-medium ${unreadOnly ? 'border-primary bg-primary text-primary-foreground' : 'border-input text-muted-foreground hover:bg-accent'}`}>Chưa đọc</button>
      </div>
      <div className="subtle-scrollbar flex-1 overflow-y-auto">
      {filteredRooms.length === 0 && <p className="px-4 py-8 text-center text-xs text-muted-foreground">{rooms.length ? 'Không có phòng phù hợp bộ lọc' : 'Chưa có phòng chat nào'}</p>}
      {filteredRooms.map((room) => {
        const Icon = room.type === 'general' ? Hash : room.type === 'group' ? Users : UserIcon;
        return (
          <button
            key={room.id}
            type="button"
            onClick={() => onPick(room.id)}
            className="flex w-full items-center gap-3 border-b border-border/50 px-4 py-3 text-left transition-colors hover:bg-accent/50"
          >
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Icon size={16} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-semibold">
                  {room.name || 'Chat'}
                </p>
                {room.unreadCount > 0 && (
                  <span className="shrink-0 rounded-full bg-destructive px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {room.unreadCount > 9 ? '9+' : room.unreadCount}
                  </span>
                )}
              </div>
              {room.lastMessage ? (
                <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                  <strong className="font-medium">{room.lastMessage.senderName}:</strong>{' '}
                  {room.lastMessage.content}
                </p>
              ) : (
                <p className="mt-0.5 text-[11px] italic text-muted-foreground">
                  Chưa có tin nhắn
                </p>
              )}
            </div>
          </button>
        );
      })}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
// Helper
// ═══════════════════════════════════════════════════════════

function formatTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const diff = now.getTime() - d.getTime();

  if (diff < 60_000) return 'vừa xong';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}p trước`;

  const hh = d.getHours().toString().padStart(2, '0');
  const mm = d.getMinutes().toString().padStart(2, '0');
  return `${hh}:${mm}`;
}
