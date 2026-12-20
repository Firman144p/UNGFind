import { requireSupabaseClient, resolveStorageUrls, supabase } from '../supabase';
import {
  BLUEPRINT_LIMITS,
  CampusAnnouncementItem,
  ChatMessageItem,
  ChatRoomId,
  DirectMessageItem,
  DirectThreadItem,
  ReportCommentItem,
  ReportItem,
  UserAffiliation,
  UserProfile,
} from '../types';
import { generateSafeId } from './supabaseService';
import { isSafeImageUrl } from '../components/SafeImage';

export interface ReplyQuoteInput {
  id: string;
  senderName: string;
  preview: string;
}

function clampString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function toMs(val: unknown): number {
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}

function toOptionalMs(val: unknown): number | undefined {
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return undefined;
}

function isMissingColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const code = String(e.code || '');
  const msg = String(e.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    (msg.includes('column') && msg.includes('does not exist'))
  );
}

export function isChatSchemaMissingError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const code = String(e.code || '');
  const msg = String(e.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
}

function resolveChatImageUrl(
  imagePath: string | undefined,
  signedUrlMap: Record<string, string>
): string | undefined {
  if (!imagePath) return undefined;
  if (
    (imagePath.startsWith('https://') ||
      imagePath.startsWith('data:image/') ||
      imagePath.startsWith('/src/assets/')) &&
    isSafeImageUrl(imagePath)
  ) {
    return imagePath;
  }
  const signed = signedUrlMap[imagePath];
  return signed && isSafeImageUrl(signed) ? signed : undefined;
}

function mapChatMessageRow(
  row: Record<string, unknown>,
  signedUrlMap: Record<string, string> = {}
): ChatMessageItem {
  const aff = row.sender_affiliation;
  const senderAffiliation: UserAffiliation =
    aff === 'lecturer' || aff === 'staff' ? aff : 'student';
  const imagePath =
    typeof row.image_path === 'string' && row.image_path ? row.image_path : undefined;
  return {
    id: String(row.id ?? ''),
    roomId: (row.room_id as ChatRoomId) ?? 'umum',
    senderId: String(row.sender_id ?? ''),
    senderName: String(row.sender_name ?? 'Mahasiswa UNG'),
    senderAffiliation,
    body: String(row.body ?? ''),
    imagePath,
    imageUrl: resolveChatImageUrl(imagePath, signedUrlMap),
    replyToId:
      typeof row.reply_to_id === 'string' && row.reply_to_id ? row.reply_to_id : undefined,
    replyToSender:
      typeof row.reply_to_sender === 'string' && row.reply_to_sender
        ? row.reply_to_sender
        : undefined,
    replyToPreview:
      typeof row.reply_to_preview === 'string' && row.reply_to_preview
        ? row.reply_to_preview
        : undefined,
    createdAtMs: toMs(row.created_at),
  };
}

function mapCommentRow(row: Record<string, unknown>): ReportCommentItem {
  return {
    id: String(row.id ?? ''),
    reportId: String(row.report_id ?? ''),
    authorId: String(row.author_id ?? ''),
    authorName: String(row.author_name ?? 'Mahasiswa UNG'),
    isReporter: Boolean(row.is_reporter),
    isPinned: Boolean(row.is_pinned),
    body: String(row.body ?? ''),
    createdAtMs: toMs(row.created_at),
  };
}

function mapDirectThreadRow(row: Record<string, unknown>): DirectThreadItem {
  return {
    id: String(row.id ?? ''),
    reportId: String(row.report_id ?? ''),
    reportTitle: String(row.report_title ?? 'Laporan UNG'),
    caseCode: String(row.case_code ?? ''),
    reporterId: String(row.reporter_id ?? ''),
    participantId: String(row.participant_id ?? ''),
    participantName: String(row.participant_name ?? 'Mahasiswa UNG'),
    lastMessagePreview: String(row.last_message_preview ?? ''),
    lastMessageAtMs: toMs(row.last_message_at),
    createdAtMs: toMs(row.created_at),
  };
}

function mapDirectMessageRow(
  row: Record<string, unknown>,
  signedUrlMap: Record<string, string> = {}
): DirectMessageItem {
  const imagePath =
    typeof row.image_path === 'string' && row.image_path ? row.image_path : undefined;
  return {
    id: String(row.id ?? ''),
    threadId: String(row.thread_id ?? ''),
    senderId: String(row.sender_id ?? ''),
    senderName: String(row.sender_name ?? 'Mahasiswa UNG'),
    body: String(row.body ?? ''),
    imagePath,
    imageUrl: resolveChatImageUrl(imagePath, signedUrlMap),
    replyToId:
      typeof row.reply_to_id === 'string' && row.reply_to_id ? row.reply_to_id : undefined,
    replyToSender:
      typeof row.reply_to_sender === 'string' && row.reply_to_sender
        ? row.reply_to_sender
        : undefined,
    replyToPreview:
      typeof row.reply_to_preview === 'string' && row.reply_to_preview
        ? row.reply_to_preview
        : undefined,
    readAtMs: toOptionalMs(row.read_at),
    createdAtMs: toMs(row.created_at),
  };
}

// ---------- Community Chat Rooms ----------

const CHAT_COLS_BASE =
  'id, room_id, sender_id, sender_name, sender_affiliation, body, created_at';
const CHAT_COLS_EXT = `${CHAT_COLS_BASE}, image_path, reply_to_id, reply_to_sender, reply_to_preview`;

export async function fetchChatMessages(roomId: ChatRoomId): Promise<ChatMessageItem[]> {
  const client = requireSupabaseClient();
  const primary = await client
    .from('chat_messages')
    .select(CHAT_COLS_EXT)
    .eq('room_id', roomId)
    .order('created_at', { ascending: false })
    .limit(80);

  let rowsData: Record<string, unknown>[] | null = primary.data as Record<string, unknown>[] | null;
  let error = primary.error;

  if (error && isMissingColumnError(error)) {
    const fallback = await client
      .from('chat_messages')
      .select(CHAT_COLS_BASE)
      .eq('room_id', roomId)
      .order('created_at', { ascending: false })
      .limit(80);
    rowsData = fallback.data as Record<string, unknown>[] | null;
    error = fallback.error;
  }

  if (error) throw error;
  const rows = (rowsData || []).slice().reverse();
  const paths = rows
    .map((r) => (typeof r.image_path === 'string' ? r.image_path : ''))
    .filter(Boolean);
  const signedMap = await resolveStorageUrls(paths);
  return rows.map((row) => mapChatMessageRow(row, signedMap));
}

export async function fetchAllChatMessagesAdmin(limit = 80): Promise<ChatMessageItem[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('chat_messages')
    .select(CHAT_COLS_BASE)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return ((data || []) as Record<string, unknown>[]).map((row) => mapChatMessageRow(row));
}

export async function sendChatMessage(
  roomId: ChatRoomId,
  body: string,
  profile: UserProfile,
  options?: {
    imagePath?: string;
    imageUrl?: string;
    replyTo?: ReplyQuoteInput | null;
  }
): Promise<ChatMessageItem> {
  const client = requireSupabaseClient();
  const cleanBody = clampString(
    body || (options?.imagePath ? '📷 Foto' : ''),
    BLUEPRINT_LIMITS.MAX_CHAT_MESSAGE_LENGTH
  );
  if (!cleanBody) {
    throw new Error('Pesan tidak boleh kosong.');
  }

  const basePayload = {
    id: generateSafeId('msg'),
    room_id: roomId,
    sender_id: profile.uid,
    sender_name: clampString(
      profile.displayName || 'Mahasiswa UNG',
      BLUEPRINT_LIMITS.MAX_DISPLAY_NAME_LENGTH
    ),
    sender_affiliation: profile.affiliation,
    body: cleanBody,
  };

  const extPayload: Record<string, unknown> = { ...basePayload };
  if (options?.imagePath) extPayload.image_path = options.imagePath;
  if (options?.replyTo) {
    extPayload.reply_to_id = options.replyTo.id;
    extPayload.reply_to_sender = clampString(options.replyTo.senderName, 120);
    extPayload.reply_to_preview = clampString(options.replyTo.preview, 160);
  }

  let { data, error } = await client
    .from('chat_messages')
    .insert(extPayload)
    .select(CHAT_COLS_EXT)
    .single();

  if (error && isMissingColumnError(error)) {
    if (options?.imagePath) {
      const imgOnlyPayload = { ...basePayload, image_path: options.imagePath };
      ({ data, error } = await client
        .from('chat_messages')
        .insert(imgOnlyPayload)
        .select(`${CHAT_COLS_BASE}, image_path`)
        .single());

      if (error && isMissingColumnError(error)) {
        throw new Error(
          'Kolom foto chat (image_path) belum aktif di Supabase. Jalankan migrasi supabase/migrations/0017_fix_chat_photos.sql di SQL Editor Supabase.'
        );
      }
    } else {
      ({ data, error } = await client
        .from('chat_messages')
        .insert(basePayload)
        .select(CHAT_COLS_BASE)
        .single());
    }
  }

  if (error || !data) throw error || new Error('Gagal mengirim pesan.');
  const mapped = mapChatMessageRow(data as Record<string, unknown>);
  if (!mapped.imageUrl && mapped.imagePath) {
    if (options?.imageUrl && isSafeImageUrl(options.imageUrl)) {
      mapped.imageUrl = options.imageUrl;
    } else {
      const signedMap = await resolveStorageUrls([mapped.imagePath]);
      mapped.imageUrl = resolveChatImageUrl(mapped.imagePath, signedMap);
    }
  }
  return mapped;
}

export async function deleteChatMessage(messageId: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.from('chat_messages').delete().eq('id', messageId);
  if (error) throw error;
}

export function subscribeChatRoom(
  roomId: ChatRoomId,
  onInsert: (msg: ChatMessageItem) => void,
  onDelete: (id: string) => void
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  const channel = client
    .channel(`chat-room-${roomId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'chat_messages',
        filter: `room_id=eq.${roomId}`,
      },
      async (payload) => {
        if (payload.new) {
          const row = payload.new as Record<string, unknown>;
          const imgPath =
            typeof row.image_path === 'string' && row.image_path ? row.image_path : '';
          const signedMap = imgPath ? await resolveStorageUrls([imgPath]) : {};
          onInsert(mapChatMessageRow(row, signedMap));
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'DELETE',
        schema: 'public',
        table: 'chat_messages',
        filter: `room_id=eq.${roomId}`,
      },
      (payload) => {
        const oldRow = payload.old as { id?: string } | undefined;
        if (oldRow?.id) onDelete(String(oldRow.id));
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

// ---------- Report Comments ----------

const COMMENT_COLS_BASE = 'id, report_id, author_id, author_name, is_reporter, body, created_at';
const COMMENT_COLS_EXT = `${COMMENT_COLS_BASE}, is_pinned`;

export async function fetchReportComments(reportId: string): Promise<ReportCommentItem[]> {
  const client = requireSupabaseClient();
  const primary = await client
    .from('report_comments')
    .select(COMMENT_COLS_EXT)
    .eq('report_id', reportId)
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(100);

  let rowsData: Record<string, unknown>[] | null = primary.data as Record<string, unknown>[] | null;
  let error = primary.error;

  if (error && isMissingColumnError(error)) {
    const fallback = await client
      .from('report_comments')
      .select(COMMENT_COLS_BASE)
      .eq('report_id', reportId)
      .order('created_at', { ascending: true })
      .limit(100);
    rowsData = fallback.data as Record<string, unknown>[] | null;
    error = fallback.error;
  }

  if (error) throw error;
  return (rowsData || []).map(mapCommentRow);
}

export async function fetchAllCommentsAdmin(limit = 80): Promise<ReportCommentItem[]> {
  const client = requireSupabaseClient();
  const primary = await client
    .from('report_comments')
    .select(COMMENT_COLS_EXT)
    .order('created_at', { ascending: false })
    .limit(limit);

  let rowsData: Record<string, unknown>[] | null = primary.data as Record<string, unknown>[] | null;
  let error = primary.error;

  if (error && isMissingColumnError(error)) {
    const fallback = await client
      .from('report_comments')
      .select(COMMENT_COLS_BASE)
      .order('created_at', { ascending: false })
      .limit(limit);
    rowsData = fallback.data as Record<string, unknown>[] | null;
    error = fallback.error;
  }

  if (error) throw error;
  return (rowsData || []).map(mapCommentRow);
}

export async function postReportComment(
  reportId: string,
  body: string,
  profile: UserProfile
): Promise<ReportCommentItem> {
  const client = requireSupabaseClient();
  const cleanBody = clampString(body, BLUEPRINT_LIMITS.MAX_COMMENT_LENGTH);
  if (!cleanBody) {
    throw new Error('Komentar tidak boleh kosong.');
  }

  const payload = {
    id: generateSafeId('cmt'),
    report_id: reportId,
    author_id: profile.uid,
    author_name: clampString(
      profile.displayName || 'Mahasiswa UNG',
      BLUEPRINT_LIMITS.MAX_DISPLAY_NAME_LENGTH
    ),
    body: cleanBody,
  };

  let { data, error } = await client
    .from('report_comments')
    .insert(payload)
    .select(COMMENT_COLS_EXT)
    .single();

  if (error && isMissingColumnError(error)) {
    ({ data, error } = await client
      .from('report_comments')
      .insert(payload)
      .select(COMMENT_COLS_BASE)
      .single());
  }

  if (error || !data) throw error || new Error('Gagal mengirim komentar.');
  return mapCommentRow(data as Record<string, unknown>);
}

export async function togglePinReportComment(
  commentId: string,
  isPinned: boolean
): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client
    .from('report_comments')
    .update({ is_pinned: isPinned })
    .eq('id', commentId);
  if (error) throw error;
}

export async function deleteReportComment(commentId: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.from('report_comments').delete().eq('id', commentId);
  if (error) throw error;
}

export function subscribeReportComments(
  reportId: string,
  onInsert: (comment: ReportCommentItem) => void,
  onDelete: (id: string) => void,
  onUpdate?: (comment: ReportCommentItem) => void
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  const channel = client
    .channel(`report-comments-${reportId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'report_comments',
        filter: `report_id=eq.${reportId}`,
      },
      (payload) => {
        if (payload.new) {
          onInsert(mapCommentRow(payload.new as Record<string, unknown>));
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'report_comments',
        filter: `report_id=eq.${reportId}`,
      },
      (payload) => {
        if (payload.new && onUpdate) {
          onUpdate(mapCommentRow(payload.new as Record<string, unknown>));
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'DELETE',
        schema: 'public',
        table: 'report_comments',
        filter: `report_id=eq.${reportId}`,
      },
      (payload) => {
        const oldRow = payload.old as { id?: string } | undefined;
        if (oldRow?.id) onDelete(String(oldRow.id));
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

// ---------- Direct Owner / Reporter Chat ----------

export async function fetchMyDirectThreads(uid: string): Promise<DirectThreadItem[]> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uid)) {
    throw new Error('ID pengguna tidak valid.');
  }
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('direct_threads')
    .select(
      'id, report_id, report_title, case_code, reporter_id, participant_id, participant_name, last_message_preview, last_message_at, created_at'
    )
    .or(`participant_id.eq.${uid},reporter_id.eq.${uid}`)
    .order('last_message_at', { ascending: false })
    .limit(60);

  if (error) throw error;
  return ((data || []) as Record<string, unknown>[]).map(mapDirectThreadRow);
}

export async function getOrCreateDirectThread(
  report: ReportItem,
  profile: UserProfile
): Promise<DirectThreadItem> {
  if (report.reporterId === profile.uid) {
    throw new Error('Anda adalah pemilik/pelapor laporan ini.');
  }

  const client = requireSupabaseClient();
  const { data: existing, error: fetchErr } = await client
    .from('direct_threads')
    .select(
      'id, report_id, report_title, case_code, reporter_id, participant_id, participant_name, last_message_preview, last_message_at, created_at'
    )
    .eq('report_id', report.id)
    .eq('participant_id', profile.uid)
    .maybeSingle();

  if (fetchErr) throw fetchErr;
  if (existing) {
    return mapDirectThreadRow(existing as Record<string, unknown>);
  }

  const { data: created, error: insertErr } = await client
    .from('direct_threads')
    .insert({
      id: generateSafeId('dm'),
      report_id: report.id,
      report_title: clampString(report.title, BLUEPRINT_LIMITS.MAX_TITLE_LENGTH),
      case_code: report.caseCode,
      reporter_id: report.reporterId,
      participant_id: profile.uid,
      participant_name: clampString(
        profile.displayName || 'Mahasiswa UNG',
        BLUEPRINT_LIMITS.MAX_DISPLAY_NAME_LENGTH
      ),
    })
    .select(
      'id, report_id, report_title, case_code, reporter_id, participant_id, participant_name, last_message_preview, last_message_at, created_at'
    )
    .single();

  if (insertErr || !created) {
    throw insertErr || new Error('Gagal memulai percakapan langsung.');
  }
  return mapDirectThreadRow(created as Record<string, unknown>);
}

const DM_COLS_BASE = 'id, thread_id, sender_id, sender_name, body, created_at';
const DM_COLS_EXT = `${DM_COLS_BASE}, image_path, reply_to_id, reply_to_sender, reply_to_preview, read_at`;

export async function fetchDirectMessages(threadId: string): Promise<DirectMessageItem[]> {
  const client = requireSupabaseClient();
  const primary = await client
    .from('direct_messages')
    .select(DM_COLS_EXT)
    .eq('thread_id', threadId)
    .order('created_at', { ascending: true })
    .limit(120);

  let rowsData: Record<string, unknown>[] | null = primary.data as Record<string, unknown>[] | null;
  let error = primary.error;

  if (error && isMissingColumnError(error)) {
    const fallback = await client
      .from('direct_messages')
      .select(DM_COLS_BASE)
      .eq('thread_id', threadId)
      .order('created_at', { ascending: true })
      .limit(120);
    rowsData = fallback.data as Record<string, unknown>[] | null;
    error = fallback.error;
  }

  if (error) throw error;
  const rows = rowsData || [];
  const paths = rows
    .map((r) => (typeof r.image_path === 'string' ? r.image_path : ''))
    .filter(Boolean);
  const signedMap = await resolveStorageUrls(paths);
  return rows.map((row) => mapDirectMessageRow(row, signedMap));
}

export async function sendDirectMessage(
  threadId: string,
  body: string,
  profile: UserProfile,
  options?: {
    imagePath?: string;
    imageUrl?: string;
    replyTo?: ReplyQuoteInput | null;
  }
): Promise<DirectMessageItem> {
  const client = requireSupabaseClient();
  const cleanBody = clampString(
    body || (options?.imagePath ? '📷 Foto' : ''),
    BLUEPRINT_LIMITS.MAX_DIRECT_MESSAGE_LENGTH
  );
  if (!cleanBody) {
    throw new Error('Pesan tidak boleh kosong.');
  }

  const basePayload = {
    id: generateSafeId('dmsg'),
    thread_id: threadId,
    sender_id: profile.uid,
    sender_name: clampString(
      profile.displayName || 'Mahasiswa UNG',
      BLUEPRINT_LIMITS.MAX_DISPLAY_NAME_LENGTH
    ),
    body: cleanBody,
  };

  const extPayload: Record<string, unknown> = { ...basePayload };
  if (options?.imagePath) extPayload.image_path = options.imagePath;
  if (options?.replyTo) {
    extPayload.reply_to_id = options.replyTo.id;
    extPayload.reply_to_sender = clampString(options.replyTo.senderName, 120);
    extPayload.reply_to_preview = clampString(options.replyTo.preview, 160);
  }

  let { data, error } = await client
    .from('direct_messages')
    .insert(extPayload)
    .select(DM_COLS_EXT)
    .single();

  if (error && isMissingColumnError(error)) {
    if (options?.imagePath) {
      const imgOnlyPayload = { ...basePayload, image_path: options.imagePath };
      ({ data, error } = await client
        .from('direct_messages')
        .insert(imgOnlyPayload)
        .select(`${DM_COLS_BASE}, image_path`)
        .single());

      if (error && isMissingColumnError(error)) {
        throw new Error(
          'Kolom foto chat (image_path) belum aktif di Supabase. Jalankan migrasi supabase/migrations/0017_fix_chat_photos.sql di SQL Editor Supabase.'
        );
      }
    } else {
      ({ data, error } = await client
        .from('direct_messages')
        .insert(basePayload)
        .select(DM_COLS_BASE)
        .single());
    }
  }

  if (error || !data) throw error || new Error('Gagal mengirim pesan langsung.');
  const mapped = mapDirectMessageRow(data as Record<string, unknown>);
  if (!mapped.imageUrl && mapped.imagePath) {
    if (options?.imageUrl && isSafeImageUrl(options.imageUrl)) {
      mapped.imageUrl = options.imageUrl;
    } else {
      const signedMap = await resolveStorageUrls([mapped.imagePath]);
      mapped.imageUrl = resolveChatImageUrl(mapped.imagePath, signedMap);
    }
  }
  return mapped;
}

export async function markDirectMessagesRead(
  threadId: string,
  myUid: string
): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client
    .from('direct_messages')
    .update({ read_at: new Date().toISOString() })
    .eq('thread_id', threadId)
    .neq('sender_id', myUid)
    .is('read_at', null);

  if (error && !isMissingColumnError(error)) {
    // Non-fatal for UX; keep chat usable
    return;
  }
}

export async function deleteDirectMessage(messageId: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.from('direct_messages').delete().eq('id', messageId);
  if (error) throw error;
}

export function subscribeDirectMessages(
  threadId: string,
  onInsert: (msg: DirectMessageItem) => void,
  onDelete: (id: string) => void,
  onUpdate?: (msg: DirectMessageItem) => void
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  const channel = client
    .channel(`direct-messages-${threadId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'direct_messages',
        filter: `thread_id=eq.${threadId}`,
      },
      async (payload) => {
        if (payload.new) {
          const row = payload.new as Record<string, unknown>;
          const imgPath =
            typeof row.image_path === 'string' && row.image_path ? row.image_path : '';
          const signedMap = imgPath ? await resolveStorageUrls([imgPath]) : {};
          onInsert(mapDirectMessageRow(row, signedMap));
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'direct_messages',
        filter: `thread_id=eq.${threadId}`,
      },
      (payload) => {
        if (payload.new && onUpdate) {
          onUpdate(mapDirectMessageRow(payload.new as Record<string, unknown>));
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'DELETE',
        schema: 'public',
        table: 'direct_messages',
        filter: `thread_id=eq.${threadId}`,
      },
      (payload) => {
        const oldRow = payload.old as { id?: string } | undefined;
        if (oldRow?.id) onDelete(String(oldRow.id));
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export function subscribeDirectThreads(onChange: () => void): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  const channel = client
    .channel('direct-threads-updates')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'direct_threads',
      },
      () => {
        onChange();
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

// ---------- Global Realtime Notifications ----------

export interface LostReportAlertPayload {
  id: string;
  title: string;
  location: string;
  campusArea: string;
  caseCode: string;
  reporterId: string;
  status: string;
  createdAtMs: number;
}

export function subscribeGlobalChatMessages(
  onInsert: (msg: ChatMessageItem) => void
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  const channel = client
    .channel('global-chat-message-alerts')
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'chat_messages',
      },
      (payload) => {
        if (payload.new) {
          onInsert(mapChatMessageRow(payload.new as Record<string, unknown>));
        }
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export function subscribeGlobalDirectMessages(
  onInsert: (msg: DirectMessageItem) => void
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  const channel = client
    .channel('global-direct-message-alerts')
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'direct_messages',
      },
      (payload) => {
        if (payload.new) {
          onInsert(mapDirectMessageRow(payload.new as Record<string, unknown>));
        }
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export function subscribeNewLostReports(
  onLostReport: (report: LostReportAlertPayload) => void
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  const mapPayload = (row: Record<string, unknown>): LostReportAlertPayload => ({
    id: String(row.id ?? ''),
    title: String(row.title ?? 'Barang hilang'),
    location: String(row.location ?? ''),
    campusArea: String(row.campus_area ?? ''),
    caseCode: String(row.case_code ?? ''),
    reporterId: String(row.reporter_id ?? ''),
    status: String(row.status ?? 'Pending Review'),
    createdAtMs: toMs(row.created_at),
  });

  const channel = client
    .channel('global-lost-report-alerts')
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'reports',
        filter: 'type=eq.Lost',
      },
      (payload) => {
        if (payload.new) {
          const item = mapPayload(payload.new as Record<string, unknown>);
          if (item.id) onLostReport(item);
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'reports',
        filter: 'type=eq.Lost',
      },
      (payload) => {
        const next = payload.new as Record<string, unknown> | undefined;
        const prev = payload.old as Record<string, unknown> | undefined;
        if (!next) return;
        const nextStatus = String(next.status ?? '');
        const prevStatus = String(prev?.status ?? '');
        if (nextStatus === 'Active' && prevStatus !== 'Active') {
          const item = mapPayload(next);
          if (item.id) onLostReport(item);
        }
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

// ---------- Ephemeral Typing Indicator (Realtime Broadcast) ----------

export interface TypingChannelHandle {
  notifyTyping: (isTyping: boolean) => void;
  cleanup: () => void;
}

export function createTypingChannel(
  channelKey: string,
  myUid: string,
  myName: string,
  onTypingChange: (typingUsers: { uid: string; name: string }[]) => void
): TypingChannelHandle {
  if (!supabase) {
    return { notifyTyping: () => {}, cleanup: () => {} };
  }
  const client = supabase;
  const activeTypers = new Map<string, { name: string; timer: number }>();

  const emitList = () => {
    onTypingChange(
      Array.from(activeTypers.entries()).map(([uid, info]) => ({
        uid,
        name: info.name,
      }))
    );
  };

  const channel = client
    .channel(`typing:${channelKey}`, {
      config: { broadcast: { self: false } },
    })
    .on('broadcast', { event: 'typing' }, (payload) => {
      const data = payload.payload as { uid?: string; name?: string; isTyping?: boolean } | undefined;
      if (!data?.uid || data.uid === myUid) return;

      const existing = activeTypers.get(data.uid);
      if (existing) window.clearTimeout(existing.timer);

      if (data.isTyping) {
        const timer = window.setTimeout(() => {
          activeTypers.delete(data.uid!);
          emitList();
        }, 3500);
        activeTypers.set(data.uid, {
          name: (data.name || 'Seseorang').split(' ')[0],
          timer,
        });
      } else {
        activeTypers.delete(data.uid);
      }
      emitList();
    })
    .subscribe();

  return {
    notifyTyping: (isTyping: boolean) => {
      void channel.send({
        type: 'broadcast',
        event: 'typing',
        payload: {
          uid: myUid,
          name: (myName || 'Mahasiswa').split(' ')[0],
          isTyping,
        },
      });
    },
    cleanup: () => {
      for (const info of activeTypers.values()) {
        window.clearTimeout(info.timer);
      }
      activeTypers.clear();
      void client.removeChannel(channel);
    },
  };
}

// ---------- Realtime Campus Announcements ----------

export function subscribeCampusAnnouncements(
  onChange: (item?: CampusAnnouncementItem) => void
): () => void {
  if (!supabase) return () => {};
  const client = supabase;
  const channel = client
    .channel('campus-announcements-live')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'campus_announcements',
      },
      () => {
        onChange();
      }
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

