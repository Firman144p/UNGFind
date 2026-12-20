import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  formatReadableError,
  isStorageConfigured,
  resolveStorageUrls,
  uploadChatPhoto,
} from '../supabase';
import { SPAM_LIMITS, validateNoSpamText } from '../utils/antiSpam';
import {
  AFFILIATION_OPTIONS,
  AppRoute,
  BLUEPRINT_LIMITS,
  CHAT_ROOMS,
  ChatMessageItem,
  ChatRoomId,
  DirectMessageItem,
  DirectThreadItem,
  UserProfile,
} from '../types';
import {
  PREVIEW_CHAT_MESSAGES,
  PREVIEW_DIRECT_MESSAGES,
  PREVIEW_DIRECT_THREADS,
  PREVIEW_DISABLED_REASON,
} from '../data/previewConfig';
import {
  ReplyQuoteInput,
  TypingChannelHandle,
  createTypingChannel,
  deleteChatMessage,
  deleteDirectMessage,
  fetchChatMessages,
  fetchDirectMessages,
  fetchMyDirectThreads,
  isChatSchemaMissingError,
  markDirectMessagesRead,
  sendChatMessage,
  sendDirectMessage,
  subscribeChatRoom,
  subscribeDirectMessages,
  subscribeDirectThreads,
} from '../services/chatService';
import { DemoTag } from '../components/StatusPill';
import { isSafeImageUrl } from '../components/SafeImage';

interface ChatRoomPageProps {
  user: UserProfile;
  previewMode?: boolean;
  initialTab?: 'rooms' | 'direct';
  initialRoom?: ChatRoomId;
  initialThreadId?: string | null;
  unreadRoomCounts?: Record<ChatRoomId, number>;
  unreadDirectCounts?: Record<string, number>;
  onActiveViewChange?: (view: {
    tab: 'rooms' | 'direct';
    roomId: ChatRoomId;
    threadId: string | null;
  }) => void;
  onNavigate: (route: AppRoute) => void;
  onOpenReport: (reportId: string) => void;
}

function formatChatTime(ms: number): string {
  const date = new Date(ms);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return date.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return date.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getAffiliationLabel(value: string): string {
  return AFFILIATION_OPTIONS.find((opt) => opt.value === value)?.label || 'Mahasiswa';
}

function validateSelectedChatPhoto(file: File): string | null {
  const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type)) {
    return 'Format gambar tidak didukung. Pilih foto JPG, PNG, atau WebP.';
  }
  if (file.size > BLUEPRINT_LIMITS.MAX_SOURCE_PHOTO_BYTES) {
    return 'Ukuran foto melebihi 5 MB. Pilih gambar yang lebih kecil.';
  }
  return null;
}

interface ChatBubblePhotoProps {
  imageUrl?: string;
  imagePath?: string;
  alt: string;
  isMine: boolean;
  onOpenLightbox: (url: string) => void;
  onImageLoad?: () => void;
}

const ChatBubblePhoto: React.FC<ChatBubblePhotoProps> = ({
  imageUrl,
  imagePath,
  alt,
  isMine,
  onOpenLightbox,
  onImageLoad,
}) => {
  const [resolvedUrl, setResolvedUrl] = useState<string | undefined>(
    isSafeImageUrl(imageUrl) ? imageUrl : undefined
  );
  const [loadFailed, setLoadFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (isSafeImageUrl(imageUrl)) {
      setResolvedUrl(imageUrl);
      setLoadFailed(false);
    }
  }, [imageUrl]);

  const refreshSignedUrl = useCallback(async () => {
    if (!imagePath || retrying) return;
    setRetrying(true);
    try {
      const map = await resolveStorageUrls([imagePath]);
      const fresh = map[imagePath];
      if (isSafeImageUrl(fresh)) {
        setResolvedUrl(fresh);
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
    } catch {
      setLoadFailed(true);
    } finally {
      setRetrying(false);
    }
  }, [imagePath, retrying]);

  useEffect(() => {
    if (!resolvedUrl && imagePath && !loadFailed && !retrying) {
      void refreshSignedUrl();
    }
  }, [resolvedUrl, imagePath, loadFailed, retrying, refreshSignedUrl]);

  if (isSafeImageUrl(resolvedUrl) && !loadFailed) {
    return (
      <button
        type="button"
        onClick={() => onOpenLightbox(resolvedUrl)}
        className="overflow-hidden rounded-lg border border-black/10 dark:border-white/15 block max-w-[260px] bg-black/5"
      >
        <img
          src={resolvedUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          onLoad={onImageLoad}
          onError={() => {
            setLoadFailed(true);
          }}
          className="max-h-60 w-auto max-w-full object-cover hover:opacity-95 transition-opacity"
        />
      </button>
    );
  }

  if (!imagePath) return null;

  return (
    <button
      type="button"
      onClick={() => void refreshSignedUrl()}
      disabled={retrying}
      className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[12px] border transition-colors ${
        isMine
          ? 'bg-white/15 border-white/30 text-light-on-primary hover:bg-white/25'
          : 'bg-light-surface-container-low border-light-outline-variant/60 text-light-on-surface-variant hover:text-light-primary'
      }`}
    >
      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
        {retrying ? 'hourglass_top' : 'broken_image'}
      </span>
      <span>{retrying ? 'Memuat foto...' : 'Foto gagal dimuat · Ketuk untuk muat ulang'}</span>
    </button>
  );
};

export const ChatRoomPage: React.FC<ChatRoomPageProps> = ({
  user,
  previewMode = false,
  initialTab = 'rooms',
  initialRoom = 'umum',
  initialThreadId = null,
  unreadRoomCounts = { umum: 0, 'barang-hilang': 0, 'barang-temuan': 0 },
  unreadDirectCounts = {},
  onActiveViewChange,
  onNavigate,
  onOpenReport,
}) => {
  const [activeTab, setActiveTab] = useState<'rooms' | 'direct'>(initialTab);
  const [activeRoom, setActiveRoom] = useState<ChatRoomId>(initialRoom);

  // Community Room Chat state
  const [roomMessages, setRoomMessages] = useState<ChatMessageItem[]>([]);
  const [loadingRoom, setLoadingRoom] = useState(false);
  const [roomDraft, setRoomDraft] = useState('');
  const [sendingRoom, setSendingRoom] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [hasNewRoomBubble, setHasNewRoomBubble] = useState(false);
  const [roomReplyTo, setRoomReplyTo] = useState<ReplyQuoteInput | null>(null);
  const [roomPendingFile, setRoomPendingFile] = useState<File | null>(null);
  const [roomPendingPreview, setRoomPendingPreview] = useState<string | null>(null);
  const [roomTypers, setRoomTypers] = useState<{ uid: string; name: string }[]>([]);
  const roomScrollRef = useRef<HTMLDivElement>(null);
  const roomNearBottomRef = useRef(true);
  const roomBottomRef = useRef<HTMLDivElement>(null);
  const roomFileInputRef = useRef<HTMLInputElement>(null);
  const roomTypingRef = useRef<TypingChannelHandle | null>(null);
  const roomTypingTimeoutRef = useRef<number | null>(null);

  // Direct Chat state
  const [threads, setThreads] = useState<DirectThreadItem[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(initialThreadId);
  const [loadingThreads, setLoadingThreads] = useState(false);
  const [directMessages, setDirectMessages] = useState<DirectMessageItem[]>([]);
  const [loadingDirectMsgs, setLoadingDirectMsgs] = useState(false);
  const [directDraft, setDirectDraft] = useState('');
  const [sendingDirect, setSendingDirect] = useState(false);
  const [directError, setDirectError] = useState<string | null>(null);
  const [hasNewDirectBubble, setHasNewDirectBubble] = useState(false);
  const [directReplyTo, setDirectReplyTo] = useState<ReplyQuoteInput | null>(null);
  const [directPendingFile, setDirectPendingFile] = useState<File | null>(null);
  const [directPendingPreview, setDirectPendingPreview] = useState<string | null>(null);
  const [directTypers, setDirectTypers] = useState<{ uid: string; name: string }[]>([]);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const directScrollRef = useRef<HTMLDivElement>(null);
  const directNearBottomRef = useRef(true);
  const directBottomRef = useRef<HTMLDivElement>(null);
  const directFileInputRef = useRef<HTMLInputElement>(null);
  const directTypingRef = useRef<TypingChannelHandle | null>(null);
  const directTypingTimeoutRef = useRef<number | null>(null);

  const totalRoomUnread =
    (unreadRoomCounts.umum || 0) +
    (unreadRoomCounts['barang-hilang'] || 0) +
    (unreadRoomCounts['barang-temuan'] || 0);
  const totalDirectUnread = Object.values(unreadDirectCounts).reduce(
    (sum, count) => sum + count,
    0
  );

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setActiveRoom(initialRoom);
  }, [initialRoom]);

  useEffect(() => {
    if (initialThreadId) {
      setSelectedThreadId(initialThreadId);
      setActiveTab('direct');
    }
  }, [initialThreadId]);

  useEffect(() => {
    onActiveViewChange?.({
      tab: activeTab,
      roomId: activeRoom,
      threadId: activeTab === 'direct' ? selectedThreadId : null,
    });
  }, [activeTab, activeRoom, selectedThreadId, onActiveViewChange]);

  // Load & subscribe Community Room Chat
  useEffect(() => {
    if (activeTab !== 'rooms') return;

    if (previewMode) {
      setRoomMessages(PREVIEW_CHAT_MESSAGES.filter((m) => m.roomId === activeRoom));
      setLoadingRoom(false);
      setRoomError(null);
      setSchemaMissing(false);
      return;
    }

    let cancelled = false;
    setLoadingRoom(true);
    setRoomError(null);

    fetchChatMessages(activeRoom)
      .then((list) => {
        if (cancelled) return;
        setRoomMessages(list);
        setSchemaMissing(false);
      })
      .catch((err) => {
        if (cancelled) return;
        if (isChatSchemaMissingError(err)) {
          setSchemaMissing(true);
        } else {
          setRoomError(formatReadableError(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingRoom(false);
      });

    const unsubscribe = subscribeChatRoom(
      activeRoom,
      (incoming) => {
        setRoomMessages((prev) => {
          const existing = prev.find((item) => item.id === incoming.id);
          if (existing) {
            if (!existing.imageUrl && incoming.imageUrl) {
              return prev.map((item) =>
                item.id === incoming.id
                  ? {
                      ...item,
                      imagePath: incoming.imagePath ?? item.imagePath,
                      imageUrl: incoming.imageUrl,
                    }
                  : item
              );
            }
            return prev;
          }
          if (!roomNearBottomRef.current && incoming.senderId !== user.uid) {
            setHasNewRoomBubble(true);
          }
          return [...prev, incoming];
        });
      },
      (deletedId) => {
        setRoomMessages((prev) => prev.filter((item) => item.id !== deletedId));
      }
    );

    const typingHandle = createTypingChannel(
      `room-${activeRoom}`,
      user.uid,
      user.displayName,
      setRoomTypers
    );
    roomTypingRef.current = typingHandle;

    return () => {
      cancelled = true;
      unsubscribe();
      typingHandle.cleanup();
      roomTypingRef.current = null;
      setRoomTypers([]);
      if (roomTypingTimeoutRef.current) window.clearTimeout(roomTypingTimeoutRef.current);
    };
  }, [activeTab, activeRoom, previewMode, user.uid, user.displayName]);

  useEffect(() => {
    setHasNewRoomBubble(false);
    setRoomReplyTo(null);
    roomNearBottomRef.current = true;
  }, [activeRoom, activeTab]);

  useEffect(() => {
    if (roomNearBottomRef.current) {
      roomBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [roomMessages.length]);

  // Load & subscribe Direct Threads
  const refreshThreads = useCallback(async () => {
    if (previewMode) {
      setThreads(PREVIEW_DIRECT_THREADS);
      setSelectedThreadId((prev) => prev || PREVIEW_DIRECT_THREADS[0]?.id || null);
      setLoadingThreads(false);
      setDirectError(null);
      return;
    }

    setLoadingThreads(true);
    setDirectError(null);
    try {
      const list = await fetchMyDirectThreads(user.uid);
      setThreads(list);
      setSchemaMissing(false);
      setSelectedThreadId((prev) => {
        if (prev && list.some((t) => t.id === prev)) return prev;
        if (initialThreadId && list.some((t) => t.id === initialThreadId)) {
          return initialThreadId;
        }
        return list[0]?.id ?? null;
      });
    } catch (err) {
      if (isChatSchemaMissingError(err)) {
        setSchemaMissing(true);
      } else {
        setDirectError(formatReadableError(err));
      }
    } finally {
      setLoadingThreads(false);
    }
  }, [previewMode, user.uid, initialThreadId]);

  useEffect(() => {
    if (activeTab !== 'direct') return;
    void refreshThreads();
    if (previewMode) return;
    return subscribeDirectThreads(() => {
      void refreshThreads();
    });
  }, [activeTab, previewMode, refreshThreads]);

  // Load & subscribe Direct Messages for selected thread
  useEffect(() => {
    if (activeTab !== 'direct' || !selectedThreadId) {
      setDirectMessages([]);
      return;
    }

    if (previewMode) {
      setDirectMessages(
        PREVIEW_DIRECT_MESSAGES.filter((m) => m.threadId === selectedThreadId)
      );
      setLoadingDirectMsgs(false);
      return;
    }

    let cancelled = false;
    setLoadingDirectMsgs(true);
    setDirectError(null);

    fetchDirectMessages(selectedThreadId)
      .then((list) => {
        if (cancelled) return;
        setDirectMessages(list);
        if (list.some((m) => m.senderId !== user.uid && !m.readAtMs)) {
          void markDirectMessagesRead(selectedThreadId, user.uid);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (isChatSchemaMissingError(err)) {
          setSchemaMissing(true);
        } else {
          setDirectError(formatReadableError(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDirectMsgs(false);
      });

    const unsubscribe = subscribeDirectMessages(
      selectedThreadId,
      (incoming) => {
        setDirectMessages((prev) => {
          const existing = prev.find((m) => m.id === incoming.id);
          if (existing) {
            if (!existing.imageUrl && incoming.imageUrl) {
              return prev.map((m) =>
                m.id === incoming.id
                  ? {
                      ...m,
                      imagePath: incoming.imagePath ?? m.imagePath,
                      imageUrl: incoming.imageUrl,
                    }
                  : m
              );
            }
            return prev;
          }
          if (!directNearBottomRef.current && incoming.senderId !== user.uid) {
            setHasNewDirectBubble(true);
          }
          return [...prev, incoming];
        });
        if (incoming.senderId !== user.uid) {
          void markDirectMessagesRead(selectedThreadId, user.uid);
        }
      },
      (deletedId) => {
        setDirectMessages((prev) => prev.filter((m) => m.id !== deletedId));
      },
      (updated) => {
        setDirectMessages((prev) =>
          prev.map((m) =>
            m.id === updated.id
              ? { ...m, readAtMs: updated.readAtMs ?? m.readAtMs }
              : m
          )
        );
      }
    );

    const typingHandle = createTypingChannel(
      `dm-${selectedThreadId}`,
      user.uid,
      user.displayName,
      setDirectTypers
    );
    directTypingRef.current = typingHandle;

    return () => {
      cancelled = true;
      unsubscribe();
      typingHandle.cleanup();
      directTypingRef.current = null;
      setDirectTypers([]);
      if (directTypingTimeoutRef.current) window.clearTimeout(directTypingTimeoutRef.current);
    };
  }, [activeTab, selectedThreadId, previewMode, user.uid, user.displayName]);

  useEffect(() => {
    setHasNewDirectBubble(false);
    setDirectReplyTo(null);
    directNearBottomRef.current = true;
  }, [selectedThreadId, activeTab]);

  useEffect(() => {
    if (directNearBottomRef.current) {
      directBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [directMessages.length]);

  useEffect(() => {
    return () => {
      if (roomPendingPreview) URL.revokeObjectURL(roomPendingPreview);
    };
  }, [roomPendingPreview]);

  useEffect(() => {
    return () => {
      if (directPendingPreview) URL.revokeObjectURL(directPendingPreview);
    };
  }, [directPendingPreview]);

  useEffect(() => {
    if (!lightboxUrl) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxUrl(null);
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [lightboxUrl]);

  const clearRoomFile = () => {
    if (roomPendingPreview) URL.revokeObjectURL(roomPendingPreview);
    setRoomPendingFile(null);
    setRoomPendingPreview(null);
    if (roomFileInputRef.current) roomFileInputRef.current.value = '';
  };

  const clearDirectFile = () => {
    if (directPendingPreview) URL.revokeObjectURL(directPendingPreview);
    setDirectPendingFile(null);
    setDirectPendingPreview(null);
    if (directFileInputRef.current) directFileInputRef.current.value = '';
  };

  const handleRoomDraftChange = (val: string) => {
    setRoomDraft(val);
    if (previewMode || !roomTypingRef.current) return;
    roomTypingRef.current.notifyTyping(Boolean(val.trim()));
    if (roomTypingTimeoutRef.current) window.clearTimeout(roomTypingTimeoutRef.current);
    roomTypingTimeoutRef.current = window.setTimeout(() => {
      roomTypingRef.current?.notifyTyping(false);
    }, 2200);
  };

  const handleDirectDraftChange = (val: string) => {
    setDirectDraft(val);
    if (previewMode || !directTypingRef.current) return;
    directTypingRef.current.notifyTyping(Boolean(val.trim()));
    if (directTypingTimeoutRef.current) window.clearTimeout(directTypingTimeoutRef.current);
    directTypingTimeoutRef.current = window.setTimeout(() => {
      directTypingRef.current?.notifyTyping(false);
    }, 2200);
  };

  const lastRoomSentRef = useRef<number>(0);
  const lastDirectSentRef = useRef<number>(0);

  const handleSendRoomMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (previewMode || sendingRoom || (!roomDraft.trim() && !roomPendingFile)) return;
    const spamError = validateNoSpamText(roomDraft, 'Pesan');
    if (spamError) {
      setRoomError(spamError);
      return;
    }
    if (Date.now() - lastRoomSentRef.current < SPAM_LIMITS.MIN_CHAT_INTERVAL_MS) {
      setRoomError('Anda mengirim pesan terlalu cepat. Mohon tunggu sebentar.');
      return;
    }
    setSendingRoom(true);
    setRoomError(null);
    roomTypingRef.current?.notifyTyping(false);
    try {
      let uploaded: { path: string; signedUrl?: string } | undefined;
      if (roomPendingFile) {
        uploaded = await uploadChatPhoto(roomPendingFile, user.uid, activeRoom);
      }
      const created = await sendChatMessage(activeRoom, roomDraft, user, {
        imagePath: uploaded?.path,
        imageUrl: uploaded?.signedUrl,
        replyTo: roomReplyTo,
      });
      setRoomMessages((prev) => {
        const existing = prev.find((item) => item.id === created.id);
        if (existing) {
          return prev.map((item) =>
            item.id === created.id
              ? {
                  ...item,
                  imagePath: created.imagePath ?? item.imagePath,
                  imageUrl: created.imageUrl ?? item.imageUrl,
                }
              : item
          );
        }
        return [...prev, created];
      });
      lastRoomSentRef.current = Date.now();
      setRoomDraft('');
      setRoomReplyTo(null);
      clearRoomFile();
    } catch (err) {
      if (isChatSchemaMissingError(err)) {
        setSchemaMissing(true);
      } else {
        setRoomError(formatReadableError(err));
      }
    } finally {
      setSendingRoom(false);
    }
  };

  const handleDeleteRoomMessage = async (id: string) => {
    if (previewMode) return;
    setRoomError(null);
    try {
      await deleteChatMessage(id);
      setRoomMessages((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setRoomError(formatReadableError(err));
    }
  };

  const handleSendDirectMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      previewMode ||
      sendingDirect ||
      !selectedThreadId ||
      (!directDraft.trim() && !directPendingFile)
    ) {
      return;
    }
    const spamError = validateNoSpamText(directDraft, 'Pesan');
    if (spamError) {
      setDirectError(spamError);
      return;
    }
    if (Date.now() - lastDirectSentRef.current < SPAM_LIMITS.MIN_CHAT_INTERVAL_MS) {
      setDirectError('Anda mengirim pesan terlalu cepat. Mohon tunggu sebentar.');
      return;
    }
    setSendingDirect(true);
    setDirectError(null);
    directTypingRef.current?.notifyTyping(false);
    try {
      let uploaded: { path: string; signedUrl?: string } | undefined;
      if (directPendingFile) {
        uploaded = await uploadChatPhoto(directPendingFile, user.uid, selectedThreadId);
      }
      const created = await sendDirectMessage(selectedThreadId, directDraft, user, {
        imagePath: uploaded?.path,
        imageUrl: uploaded?.signedUrl,
        replyTo: directReplyTo,
      });
      setDirectMessages((prev) => {
        const existing = prev.find((item) => item.id === created.id);
        if (existing) {
          return prev.map((item) =>
            item.id === created.id
              ? {
                  ...item,
                  imagePath: created.imagePath ?? item.imagePath,
                  imageUrl: created.imageUrl ?? item.imageUrl,
                }
              : item
          );
        }
        return [...prev, created];
      });
      lastDirectSentRef.current = Date.now();
      setDirectDraft('');
      setDirectReplyTo(null);
      clearDirectFile();
      setThreads((prev) =>
        prev
          .map((t) =>
            t.id === selectedThreadId
              ? {
                  ...t,
                  lastMessagePreview: created.body.slice(0, 140),
                  lastMessageAtMs: created.createdAtMs,
                }
              : t
          )
          .sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs)
      );
    } catch (err) {
      if (isChatSchemaMissingError(err)) {
        setSchemaMissing(true);
      } else {
        setDirectError(formatReadableError(err));
      }
    } finally {
      setSendingDirect(false);
    }
  };

  const handleDeleteDirectMessage = async (id: string) => {
    if (previewMode) return;
    setDirectError(null);
    try {
      await deleteDirectMessage(id);
      setDirectMessages((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setDirectError(formatReadableError(err));
    }
  };

  const currentRoomMeta = CHAT_ROOMS.find((r) => r.id === activeRoom) || CHAT_ROOMS[0];
  const selectedThread = threads.find((t) => t.id === selectedThreadId) || null;

  return (
    <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-headline text-display-lg-mobile lg:text-headline-lg text-light-on-surface">
              Room Chat &amp; Pesan
            </h1>
            {previewMode && <DemoTag />}
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Berdiskusi bersama komunitas mahasiswa UNG atau hubungi pemilik maupun pelapor barang secara langsung.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('browse')}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-body text-label-md hover:bg-light-surface-container-low"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            search
          </span>
          <span>Jelajahi Laporan</span>
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Jenis percakapan"
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-light-surface-container border border-light-outline-variant/60 self-start"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'rooms'}
          onClick={() => setActiveTab('rooms')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-md font-body text-label-md whitespace-nowrap ${
            activeTab === 'rooms'
              ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            forum
          </span>
          <span>Room Chat Kampus</span>
          {totalRoomUnread > 0 && (
            <span className="animate-badge-pop animate-bubble-pulse inline-flex items-center justify-center min-w-[20px] h-[20px] px-1.5 rounded-full bg-light-error text-light-on-error font-mono text-[11px] font-bold leading-none tabular-nums">
              {totalRoomUnread > 99 ? '99+' : totalRoomUnread}
            </span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'direct'}
          onClick={() => setActiveTab('direct')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-md font-body text-label-md whitespace-nowrap ${
            activeTab === 'direct'
              ? 'bg-light-surface-container-lowest text-light-primary shadow-sm'
              : 'text-light-on-surface-variant hover:text-light-on-surface'
          }`}
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            chat
          </span>
          <span>Chat Pemilik / Pelapor ({threads.length})</span>
          {totalDirectUnread > 0 && (
            <span className="animate-badge-pop animate-bubble-pulse inline-flex items-center justify-center min-w-[20px] h-[20px] px-1.5 rounded-full bg-light-error text-light-on-error font-mono text-[11px] font-bold leading-none tabular-nums">
              {totalDirectUnread > 99 ? '99+' : totalDirectUnread}
            </span>
          )}
        </button>
      </div>

      {schemaMissing && !previewMode && (
        <div
          role="alert"
          className="rounded-xl bg-light-error-container/50 border border-light-error/30 p-5 flex items-start gap-3 text-light-on-error-container"
        >
          <span
            className="material-symbols-outlined text-[22px] text-light-error shrink-0 mt-0.5"
            aria-hidden="true"
          >
            database
          </span>
          <div className="flex flex-col gap-1 font-body text-body-sm">
            <span className="font-semibold">Migrasi basis data chat belum dijalankan</span>
            <span>
              Untuk mengaktifkan Room Chat, pesan langsung, dan komentar secara real-time di Supabase, jalankan file{' '}
              <span className="font-mono text-mono-sm">
                supabase/migrations/0006_chat_and_comments.sql
              </span>{' '}
              melalui SQL Editor di Dashboard Supabase Anda.
            </span>
          </div>
        </div>
      )}

      {activeTab === 'rooms' ? (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <aside className="lg:col-span-4 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-4 flex flex-col gap-2">
            <div className="px-2 pb-1">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Saluran Komunitas
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Terbuka untuk seluruh sivitas UNG · Tanpa login
              </p>
            </div>
            {CHAT_ROOMS.map((room) => {
              const isSelected = activeRoom === room.id;
              const unreadCount = unreadRoomCounts[room.id] || 0;
              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => setActiveRoom(room.id)}
                  aria-current={isSelected ? 'true' : undefined}
                  className={`w-full text-left rounded-lg p-3.5 border flex items-start gap-3 ${
                    isSelected
                      ? 'bg-light-surface-container-low border-light-primary/40 text-light-primary shadow-sm'
                      : 'bg-light-surface-container-lowest border-transparent hover:bg-light-surface-container-low text-light-on-surface'
                  }`}
                >
                  <div
                    className={`relative w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      isSelected
                        ? 'bg-light-primary text-light-on-primary'
                        : 'bg-light-surface-container text-light-on-surface-variant'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      {room.icon}
                    </span>
                    {unreadCount > 0 && !isSelected && (
                      <span className="animate-badge-pop absolute -top-1 -right-1 w-3 h-3 rounded-full bg-light-error ring-2 ring-light-surface-container-lowest" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-body text-label-md truncate">{room.label}</span>
                      {unreadCount > 0 && (
                        <span
                          aria-label={`${unreadCount} pesan belum dibaca di ${room.label}`}
                          className="animate-badge-pop animate-bubble-pulse inline-flex items-center justify-center min-w-[20px] h-[20px] px-1.5 rounded-full bg-light-error text-light-on-error font-mono text-[11px] font-bold leading-none tabular-nums shrink-0"
                        >
                          {unreadCount > 99 ? '99+' : unreadCount}
                        </span>
                      )}
                    </div>
                    <span className="font-body text-body-sm text-light-on-surface-variant line-clamp-2">
                      {room.description}
                    </span>
                  </div>
                </button>
              );
            })}
          </aside>

          <div className="lg:col-span-8 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 flex flex-col overflow-hidden min-h-[500px] max-h-[680px]">
            <div className="px-5 py-4 border-b border-light-outline-variant/50 flex flex-wrap items-center justify-between gap-3 bg-light-surface-container-low/50">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    {currentRoomMeta.icon}
                  </span>
                </div>
                <div>
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    {currentRoomMeta.label}
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {currentRoomMeta.description}
                  </p>
                </div>
              </div>
              {previewMode && <DemoTag />}
            </div>

            <div className="relative flex-1 flex flex-col min-h-0">
              <div
                ref={roomScrollRef}
                onScroll={() => {
                  const el = roomScrollRef.current;
                  if (!el) return;
                  const near = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
                  roomNearBottomRef.current = near;
                  if (near) setHasNewRoomBubble(false);
                }}
                className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col gap-3 bg-light-surface/40"
              >
                {loadingRoom ? (
                  <div className="flex-1 flex items-center justify-center text-light-on-surface-variant font-body text-body-sm">
                    Memuat pesan...
                  </div>
                ) : roomMessages.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center py-10 px-4">
                    <span
                      className="material-symbols-outlined text-[32px] text-light-on-surface-variant/70"
                      aria-hidden="true"
                    >
                      chat_bubble_outline
                    </span>
                    <h3 className="font-headline text-headline-sm text-light-on-surface">
                      Belum ada pesan di ruangan ini
                    </h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant max-w-sm">
                      Mulai percakapan untuk berbagi informasi barang hilang atau ditemukan dengan mahasiswa lainnya.
                    </p>
                  </div>
                ) : (
                  roomMessages.map((msg) => {
                    const isMine = msg.senderId === user.uid;
                    const canDelete = !previewMode && (isMine || user.role === 'admin');
                    return (
                      <article
                        key={msg.id}
                        className={`animate-msg-pop flex flex-col gap-1 max-w-[85%] sm:max-w-[75%] ${
                          isMine ? 'self-end items-end' : 'self-start items-start'
                        }`}
                      >
                        <div className="flex items-center gap-2 px-1">
                          <span className="font-body text-label-sm text-light-on-surface">
                            {isMine ? 'Anda' : msg.senderName}
                          </span>
                          <span className="font-body text-[11px] text-light-on-surface-variant">
                            {getAffiliationLabel(msg.senderAffiliation)} · {formatChatTime(msg.createdAtMs)}
                          </span>
                        </div>
                        <div
                          className={`rounded-2xl px-4 py-2.5 font-body text-body-sm whitespace-pre-wrap break-words shadow-sm flex flex-col gap-2 ${
                            isMine
                              ? 'bg-light-primary text-light-on-primary rounded-br-sm'
                              : 'bg-light-surface-container-lowest border border-light-outline-variant/60 text-light-on-surface rounded-bl-sm'
                          }`}
                        >
                          {msg.replyToPreview && (
                            <div
                              className={`rounded-lg px-2.5 py-1.5 border-l-2 text-[12px] ${
                                isMine
                                  ? 'bg-white/15 dark:bg-black/15 border-white/70 dark:border-light-on-primary/50 text-light-on-primary/90'
                                  : 'bg-light-surface-container-low border-light-primary/60 text-light-on-surface-variant'
                              }`}
                            >
                              <div className="font-semibold text-[11px]">
                                {msg.replyToSender || 'Balasan'}
                              </div>
                              <div className="line-clamp-2">{msg.replyToPreview}</div>
                            </div>
                          )}
                          {(isSafeImageUrl(msg.imageUrl) || Boolean(msg.imagePath)) && (
                            <ChatBubblePhoto
                              imageUrl={msg.imageUrl}
                              imagePath={msg.imagePath}
                              alt="Lampiran foto chat"
                              isMine={isMine}
                              onOpenLightbox={(url) => setLightboxUrl(url)}
                              onImageLoad={() => {
                                if (roomNearBottomRef.current) {
                                  roomBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
                                }
                              }}
                            />
                          )}
                          {!((isSafeImageUrl(msg.imageUrl) || Boolean(msg.imagePath)) && msg.body === '📷 Foto') && (
                            <span>{msg.body}</span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 px-1">
                          {!previewMode && (
                            <button
                              type="button"
                              onClick={() =>
                                setRoomReplyTo({
                                  id: msg.id,
                                  senderName: isMine ? user.displayName : msg.senderName,
                                  preview: msg.body.slice(0, 120),
                                })
                              }
                              className="inline-flex items-center gap-0.5 font-body text-[12px] text-light-on-surface-variant hover:text-light-primary"
                            >
                              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                reply
                              </span>
                              <span>Balas</span>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteRoomMessage(msg.id)}
                              className="font-body text-[12px] text-light-on-surface-variant hover:text-light-error"
                            >
                              Hapus
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })
                )}
                <div ref={roomBottomRef} />
              </div>

              {hasNewRoomBubble && (
                <button
                  type="button"
                  onClick={() => {
                    roomNearBottomRef.current = true;
                    setHasNewRoomBubble(false);
                    roomBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
                  }}
                  className="animate-badge-pop absolute bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-light-primary text-light-on-primary font-body text-label-sm shadow-lg"
                >
                  <span>Pesan baru</span>
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    arrow_downward
                  </span>
                </button>
              )}
            </div>

            {roomTypers.length > 0 && (
              <div className="px-4 py-1.5 text-[12px] text-light-primary bg-sky-tint/20 border-t border-light-outline-variant/30 font-body flex items-center gap-2">
                <span className="inline-flex gap-0.5" aria-hidden="true">
                  <span className="w-1.5 h-1.5 rounded-full bg-light-primary animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-light-primary animate-bounce [animation-delay:120ms]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-light-primary animate-bounce [animation-delay:240ms]" />
                </span>
                <span>
                  {roomTypers.map((t) => t.name).join(', ')} sedang mengetik...
                </span>
              </div>
            )}

            {roomError && (
              <div
                role="alert"
                className="px-4 py-2 bg-light-error-container/50 text-light-error font-body text-body-sm border-t border-light-error/20"
              >
                {roomError}
              </div>
            )}

            <form
              onSubmit={handleSendRoomMessage}
              className="p-3 sm:p-4 border-t border-light-outline-variant/50 bg-light-surface-container-lowest flex flex-col gap-2"
            >
              {roomReplyTo && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-sky-tint/30 border border-light-primary/30 text-[12px]">
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-light-primary">
                      Membalas {roomReplyTo.senderName}:
                    </span>{' '}
                    <span className="text-light-on-surface-variant truncate">
                      {roomReplyTo.preview}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRoomReplyTo(null)}
                    aria-label="Batalkan balasan"
                    className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 text-light-on-surface-variant"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      close
                    </span>
                  </button>
                </div>
              )}

              {roomPendingPreview && (
                <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-light-surface-container-low border border-light-outline-variant/60">
                  <img
                    src={roomPendingPreview}
                    alt="Pratinjau foto"
                    className="w-12 h-12 rounded-md object-cover shrink-0"
                  />
                  <span className="font-body text-[12px] text-light-on-surface-variant truncate flex-1">
                    {roomPendingFile?.name || 'Foto siap dikirim'}
                  </span>
                  <button
                    type="button"
                    onClick={clearRoomFile}
                    className="font-body text-[12px] text-light-error hover:underline shrink-0"
                  >
                    Hapus
                  </button>
                </div>
              )}

              <div className="flex items-end gap-2">
                <input
                  ref={roomFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const err = validateSelectedChatPhoto(file);
                    if (err) {
                      setRoomError(err);
                      e.target.value = '';
                      return;
                    }
                    setRoomError(null);
                    if (roomPendingPreview) URL.revokeObjectURL(roomPendingPreview);
                    setRoomPendingFile(file);
                    setRoomPendingPreview(URL.createObjectURL(file));
                  }}
                />
                <button
                  type="button"
                  disabled={previewMode || sendingRoom || schemaMissing || !isStorageConfigured}
                  title={
                    previewMode
                      ? PREVIEW_DISABLED_REASON
                      : !isStorageConfigured
                      ? 'Supabase Storage belum diaktifkan.'
                      : 'Lampirkan foto (maks 5 MB, dikompresi otomatis)'
                  }
                  onClick={() => roomFileInputRef.current?.click()}
                  aria-label="Lampirkan foto"
                  className="w-11 h-11 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest text-light-primary hover:bg-light-surface-container-low flex items-center justify-center shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    add_photo_alternate
                  </span>
                </button>
                <textarea
                  rows={2}
                  maxLength={BLUEPRINT_LIMITS.MAX_CHAT_MESSAGE_LENGTH}
                  value={roomDraft}
                  disabled={previewMode || sendingRoom || schemaMissing}
                  onChange={(e) => handleRoomDraftChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendRoomMessage(e);
                    }
                  }}
                  placeholder={
                    previewMode
                      ? 'Pengiriman pesan dinonaktifkan dalam mode pratinjau.'
                      : `Kirim pesan ke ${currentRoomMeta.label}...`
                  }
                  aria-label="Tulis pesan room chat"
                  className="flex-1 resize-none rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                />
                <button
                  type="submit"
                  disabled={
                    previewMode ||
                    sendingRoom ||
                    schemaMissing ||
                    (!roomDraft.trim() && !roomPendingFile)
                  }
                  title={previewMode ? PREVIEW_DISABLED_REASON : 'Kirim pesan'}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 min-h-[44px] rounded-lg bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container shadow-sm disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    send
                  </span>
                  <span className="hidden sm:inline">{sendingRoom ? 'Mengirim...' : 'Kirim'}</span>
                </button>
              </div>
              <div className="flex items-center justify-between text-[12px] text-light-on-surface-variant px-1">
                <span>Jangan bagikan nomor telepon, KTM, atau data pribadi sensitif di ruang publik.</span>
                <span className="font-mono tabular-nums">
                  {roomDraft.length}/{BLUEPRINT_LIMITS.MAX_CHAT_MESSAGE_LENGTH}
                </span>
              </div>
            </form>
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <aside className="lg:col-span-4 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 p-4 flex flex-col gap-2 max-h-[680px] overflow-y-auto">
            <div className="px-2 pb-1 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Daftar Percakapan
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Privat antara Anda &amp; pemilik/pelapor
                </p>
              </div>
              {previewMode && <DemoTag />}
            </div>

            {loadingThreads ? (
              <div className="py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                Memuat percakapan...
              </div>
            ) : threads.length === 0 ? (
              <div className="py-8 px-3 text-center flex flex-col items-center gap-2">
                <span
                  className="material-symbols-outlined text-[28px] text-light-on-surface-variant/70"
                  aria-hidden="true"
                >
                  mark_chat_unread
                </span>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Belum ada chat langsung. Buka salah satu laporan lalu tekan tombol{' '}
                  <strong className="text-light-on-surface">Chat Pemilik</strong> atau{' '}
                  <strong className="text-light-on-surface">Chat Pelapor</strong>.
                </p>
              </div>
            ) : (
              threads.map((thread) => {
                const isSelected = selectedThreadId === thread.id;
                const amReporter = thread.reporterId === user.uid;
                const unreadCount = unreadDirectCounts[thread.id] || 0;
                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => setSelectedThreadId(thread.id)}
                    className={`w-full text-left rounded-lg p-3.5 border flex flex-col gap-1 ${
                      isSelected
                        ? 'bg-light-surface-container-low border-light-primary/40 shadow-sm'
                        : 'bg-light-surface-container-lowest border-light-outline-variant/40 hover:bg-light-surface-container-low'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-body text-label-md text-light-on-surface truncate">
                        {thread.reportTitle}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono text-[11px] text-light-on-surface-variant">
                          {formatChatTime(thread.lastMessageAtMs)}
                        </span>
                        {unreadCount > 0 && (
                          <span
                            aria-label={`${unreadCount} pesan belum dibaca`}
                            className="animate-badge-pop animate-bubble-pulse inline-flex items-center justify-center min-w-[19px] h-[19px] px-1 rounded-full bg-light-error text-light-on-error font-mono text-[10px] font-bold leading-none tabular-nums"
                          >
                            {unreadCount > 99 ? '99+' : unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-[12px] text-light-primary">
                      <span className="font-mono">#{thread.caseCode}</span>
                      <span>·</span>
                      <span className="truncate">
                        {amReporter ? `Dengan ${thread.participantName}` : 'Chat Pemilik / Pelapor'}
                      </span>
                    </div>
                    {thread.lastMessagePreview && (
                      <p className="font-body text-body-sm text-light-on-surface-variant line-clamp-1">
                        {thread.lastMessagePreview}
                      </p>
                    )}
                  </button>
                );
              })
            )}
          </aside>

          <div className="lg:col-span-8 rounded-xl bg-light-surface-container-lowest border border-light-outline-variant/60 flex flex-col overflow-hidden min-h-[500px] max-h-[680px]">
            {!selectedThread ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center p-8">
                <div className="w-12 h-12 rounded-full bg-light-surface-container-low text-light-primary flex items-center justify-center">
                  <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                    forum
                  </span>
                </div>
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Pilih atau mulai percakapan
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant max-w-md">
                  Percakapan langsung hanya dapat dilihat oleh kedua pihak dan administrator resmi UNG Find. Email maupun nomor telepon tetap dirahasiakan.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('browse')}
                  className="px-5 py-2.5 min-h-[42px] rounded-md bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container"
                >
                  Cari Laporan untuk Dihubungi
                </button>
              </div>
            ) : (
              <>
                <div className="px-5 py-4 border-b border-light-outline-variant/50 flex flex-wrap items-center justify-between gap-3 bg-light-surface-container-low/50">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-headline text-headline-sm text-light-on-surface truncate">
                        {selectedThread.reportTitle}
                      </h2>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant">
                        #{selectedThread.caseCode}
                      </span>
                      {selectedThread.isDemo && <DemoTag />}
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {selectedThread.reporterId === user.uid
                        ? `Chat dengan ${selectedThread.participantName}`
                        : 'Chat privat dengan pemilik / pelapor laporan ini'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenReport(selectedThread.reportId)}
                    className="px-3.5 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-body text-label-sm hover:bg-light-surface-container-low whitespace-nowrap"
                  >
                    Lihat Laporan
                  </button>
                </div>

                <div className="relative flex-1 flex flex-col min-h-0">
                  <div
                    ref={directScrollRef}
                    onScroll={() => {
                      const el = directScrollRef.current;
                      if (!el) return;
                      const near = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
                      directNearBottomRef.current = near;
                      if (near) setHasNewDirectBubble(false);
                    }}
                    className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col gap-3 bg-light-surface/40"
                  >
                    {loadingDirectMsgs ? (
                      <div className="flex-1 flex items-center justify-center text-light-on-surface-variant font-body text-body-sm">
                        Memuat pesan...
                      </div>
                    ) : directMessages.length === 0 ? (
                      <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center py-10">
                        <p className="font-body text-body-sm text-light-on-surface-variant max-w-sm">
                          Belum ada pesan. Sapa pemilik atau pelapor untuk menanyakan kondisi barang secara aman.
                        </p>
                      </div>
                    ) : (
                      directMessages.map((msg) => {
                        const isMine = msg.senderId === user.uid;
                        const canDelete = !previewMode && (isMine || user.role === 'admin');
                        return (
                          <article
                            key={msg.id}
                            className={`animate-msg-pop flex flex-col gap-1 max-w-[85%] sm:max-w-[75%] ${
                              isMine ? 'self-end items-end' : 'self-start items-start'
                            }`}
                          >
                            <div className="flex items-center gap-2 px-1">
                              <span className="font-body text-label-sm text-light-on-surface">
                                {isMine ? 'Anda' : msg.senderName}
                              </span>
                              <span className="font-body text-[11px] text-light-on-surface-variant">
                                {formatChatTime(msg.createdAtMs)}
                              </span>
                            </div>
                            <div
                              className={`rounded-2xl px-4 py-2.5 font-body text-body-sm whitespace-pre-wrap break-words shadow-sm flex flex-col gap-2 ${
                                isMine
                                  ? 'bg-light-primary text-light-on-primary rounded-br-sm'
                                  : 'bg-light-surface-container-lowest border border-light-outline-variant/60 text-light-on-surface rounded-bl-sm'
                              }`}
                            >
                              {msg.replyToPreview && (
                                <div
                                  className={`rounded-lg px-2.5 py-1.5 border-l-2 text-[12px] ${
                                    isMine
                                      ? 'bg-white/15 dark:bg-black/15 border-white/70 dark:border-light-on-primary/50 text-light-on-primary/90'
                                      : 'bg-light-surface-container-low border-light-primary/60 text-light-on-surface-variant'
                                  }`}
                                >
                                  <div className="font-semibold text-[11px]">
                                    {msg.replyToSender || 'Balasan'}
                                  </div>
                                  <div className="line-clamp-2">{msg.replyToPreview}</div>
                                </div>
                              )}
                              {(isSafeImageUrl(msg.imageUrl) || Boolean(msg.imagePath)) && (
                                <ChatBubblePhoto
                                  imageUrl={msg.imageUrl}
                                  imagePath={msg.imagePath}
                                  alt="Lampiran foto chat langsung"
                                  isMine={isMine}
                                  onOpenLightbox={(url) => setLightboxUrl(url)}
                                  onImageLoad={() => {
                                    if (directNearBottomRef.current) {
                                      directBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
                                    }
                                  }}
                                />
                              )}
                              {!((isSafeImageUrl(msg.imageUrl) || Boolean(msg.imagePath)) && msg.body === '📷 Foto') && (
                                <span>{msg.body}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-3 px-1">
                              {isMine && !previewMode && (
                                <span
                                  title={msg.readAtMs ? 'Sudah dibaca' : 'Terkirim'}
                                  className={`inline-flex items-center gap-0.5 font-body text-[11px] ${
                                    msg.readAtMs
                                      ? 'text-light-primary font-semibold'
                                      : 'text-light-on-surface-variant'
                                  }`}
                                >
                                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                    {msg.readAtMs ? 'done_all' : 'done'}
                                  </span>
                                  <span>{msg.readAtMs ? 'Dibaca' : 'Terkirim'}</span>
                                </span>
                              )}
                              {!previewMode && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDirectReplyTo({
                                      id: msg.id,
                                      senderName: isMine ? user.displayName : msg.senderName,
                                      preview: msg.body.slice(0, 120),
                                    })
                                  }
                                  className="inline-flex items-center gap-0.5 font-body text-[12px] text-light-on-surface-variant hover:text-light-primary"
                                >
                                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                    reply
                                  </span>
                                  <span>Balas</span>
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDirectMessage(msg.id)}
                                  className="font-body text-[12px] text-light-on-surface-variant hover:text-light-error"
                                >
                                  Hapus
                                </button>
                              )}
                            </div>
                          </article>
                        );
                      })
                    )}
                    <div ref={directBottomRef} />
                  </div>

                  {hasNewDirectBubble && (
                    <button
                      type="button"
                      onClick={() => {
                        directNearBottomRef.current = true;
                        setHasNewDirectBubble(false);
                        directBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
                      }}
                      className="animate-badge-pop absolute bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-light-primary text-light-on-primary font-body text-label-sm shadow-lg"
                    >
                      <span>Pesan baru</span>
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        arrow_downward
                      </span>
                    </button>
                  )}
                </div>

                {directTypers.length > 0 && (
                  <div className="px-4 py-1.5 text-[12px] text-light-primary bg-sky-tint/20 border-t border-light-outline-variant/30 font-body flex items-center gap-2">
                    <span className="inline-flex gap-0.5" aria-hidden="true">
                      <span className="w-1.5 h-1.5 rounded-full bg-light-primary animate-bounce" />
                      <span className="w-1.5 h-1.5 rounded-full bg-light-primary animate-bounce [animation-delay:120ms]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-light-primary animate-bounce [animation-delay:240ms]" />
                    </span>
                    <span>
                      {directTypers.map((t) => t.name).join(', ')} sedang mengetik...
                    </span>
                  </div>
                )}

                {directError && (
                  <div
                    role="alert"
                    className="px-4 py-2 bg-light-error-container/50 text-light-error font-body text-body-sm border-t border-light-error/20"
                  >
                    {directError}
                  </div>
                )}

                <form
                  onSubmit={handleSendDirectMessage}
                  className="p-3 sm:p-4 border-t border-light-outline-variant/50 bg-light-surface-container-lowest flex flex-col gap-2"
                >
                  {directReplyTo && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-sky-tint/30 border border-light-primary/30 text-[12px]">
                      <div className="min-w-0 flex-1">
                        <span className="font-semibold text-light-primary">
                          Membalas {directReplyTo.senderName}:
                        </span>{' '}
                        <span className="text-light-on-surface-variant truncate">
                          {directReplyTo.preview}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDirectReplyTo(null)}
                        aria-label="Batalkan balasan"
                        className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 text-light-on-surface-variant"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          close
                        </span>
                      </button>
                    </div>
                  )}

                  {directPendingPreview && (
                    <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-light-surface-container-low border border-light-outline-variant/60">
                      <img
                        src={directPendingPreview}
                        alt="Pratinjau foto"
                        className="w-12 h-12 rounded-md object-cover shrink-0"
                      />
                      <span className="font-body text-[12px] text-light-on-surface-variant truncate flex-1">
                        {directPendingFile?.name || 'Foto siap dikirim'}
                      </span>
                      <button
                        type="button"
                        onClick={clearDirectFile}
                        className="font-body text-[12px] text-light-error hover:underline shrink-0"
                      >
                        Hapus
                      </button>
                    </div>
                  )}

                  <div className="flex items-end gap-2">
                    <input
                      ref={directFileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const err = validateSelectedChatPhoto(file);
                        if (err) {
                          setDirectError(err);
                          e.target.value = '';
                          return;
                        }
                        setDirectError(null);
                        if (directPendingPreview) URL.revokeObjectURL(directPendingPreview);
                        setDirectPendingFile(file);
                        setDirectPendingPreview(URL.createObjectURL(file));
                      }}
                    />
                    <button
                      type="button"
                      disabled={previewMode || sendingDirect || schemaMissing || !isStorageConfigured}
                      title={
                        previewMode
                          ? PREVIEW_DISABLED_REASON
                          : !isStorageConfigured
                          ? 'Supabase Storage belum diaktifkan.'
                          : 'Lampirkan foto (maks 5 MB, dikompresi otomatis)'
                      }
                      onClick={() => directFileInputRef.current?.click()}
                      aria-label="Lampirkan foto"
                      className="w-11 h-11 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest text-light-primary hover:bg-light-surface-container-low flex items-center justify-center shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                        add_photo_alternate
                      </span>
                    </button>
                    <textarea
                      rows={2}
                      maxLength={BLUEPRINT_LIMITS.MAX_DIRECT_MESSAGE_LENGTH}
                      value={directDraft}
                      disabled={previewMode || sendingDirect || schemaMissing}
                      onChange={(e) => handleDirectDraftChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendDirectMessage(e);
                        }
                      }}
                      placeholder={
                        previewMode
                          ? 'Pengiriman pesan dinonaktifkan dalam mode pratinjau.'
                          : 'Tulis pesan ke pemilik atau pelapor...'
                      }
                      aria-label="Tulis pesan langsung"
                      className="flex-1 resize-none rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 font-body text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                    <button
                      type="submit"
                      disabled={
                        previewMode ||
                        sendingDirect ||
                        schemaMissing ||
                        (!directDraft.trim() && !directPendingFile)
                      }
                      title={previewMode ? PREVIEW_DISABLED_REASON : 'Kirim pesan'}
                      className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 min-h-[44px] rounded-lg bg-light-primary text-light-on-primary font-body text-label-md hover:bg-light-primary-container shadow-sm disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        send
                      </span>
                      <span className="hidden sm:inline">
                        {sendingDirect ? 'Mengirim...' : 'Kirim'}
                      </span>
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[12px] text-light-on-surface-variant px-1">
                    <span>Untuk serah terima resmi, tetap lakukan verifikasi langsung dengan kartu identitas UNG.</span>
                    <span className="font-mono tabular-nums">
                      {directDraft.length}/{BLUEPRINT_LIMITS.MAX_DIRECT_MESSAGE_LENGTH}
                    </span>
                  </div>
                </form>
              </>
            )}
          </div>
        </section>
      )}

      {isSafeImageUrl(lightboxUrl) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau foto chat"
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Tutup foto"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white hover:bg-white/25 flex items-center justify-center"
          >
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
              close
            </span>
          </button>
          <img
            src={lightboxUrl}
            alt="Foto chat ukuran penuh"
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] rounded-lg object-contain shadow-2xl"
          />
        </div>
      )}
    </main>
  );
};
