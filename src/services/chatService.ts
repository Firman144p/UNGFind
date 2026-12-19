import { requireSupabaseClient, supabase } from '../supabase';
import {
  BLUEPRINT_LIMITS,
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

function mapChatMessageRow(row: Record<string, unknown>): ChatMessageItem {
  const aff = row.sender_affiliation;
  const senderAffiliation: UserAffiliation =
    aff === 'lecturer' || aff === 'staff' ? aff : 'student';
  return {
    id: String(row.id ?? ''),
    roomId: (row.room_id as ChatRoomId) ?? 'umum',
    senderId: String(row.sender_id ?? ''),
    senderName: String(row.sender_name ?? 'Mahasiswa UNG'),
    senderAffiliation,
    body: String(row.body ?? ''),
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

function mapDirectMessageRow(row: Record<string, unknown>): DirectMessageItem {
  return {
    id: String(row.id ?? ''),
    threadId: String(row.thread_id ?? ''),
    senderId: String(row.sender_id ?? ''),
    senderName: String(row.sender_name ?? 'Mahasiswa UNG'),
    body: String(row.body ?? ''),
    createdAtMs: toMs(row.created_at),
  };
}

// ---------- Community Chat Rooms ----------

export async function fetchChatMessages(roomId: ChatRoomId): Promise<ChatMessageItem[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('chat_messages')
    .select('id, room_id, sender_id, sender_name, sender_affiliation, body, created_at')
    .eq('room_id', roomId)
    .order('created_at', { ascending: false })
    .limit(80);

  if (error) throw error;
  return ((data || []) as Record<string, unknown>[]).map(mapChatMessageRow).reverse();
}

export async function fetchAllChatMessagesAdmin(limit = 80): Promise<ChatMessageItem[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('chat_messages')
    .select('id, room_id, sender_id, sender_name, sender_affiliation, body, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return ((data || []) as Record<string, unknown>[]).map(mapChatMessageRow);
}

export async function sendChatMessage(
  roomId: ChatRoomId,
  body: string,
  profile: UserProfile
): Promise<ChatMessageItem> {
  const client = requireSupabaseClient();
  const cleanBody = clampString(body, BLUEPRINT_LIMITS.MAX_CHAT_MESSAGE_LENGTH);
  if (!cleanBody) {
    throw new Error('Pesan tidak boleh kosong.');
  }

  const { data, error } = await client
    .from('chat_messages')
    .insert({
      id: generateSafeId('msg'),
      room_id: roomId,
      sender_id: profile.uid,
      sender_name: clampString(
        profile.displayName || 'Mahasiswa UNG',
        BLUEPRINT_LIMITS.MAX_DISPLAY_NAME_LENGTH
      ),
      sender_affiliation: profile.affiliation,
      body: cleanBody,
    })
    .select('id, room_id, sender_id, sender_name, sender_affiliation, body, created_at')
    .single();

  if (error || !data) throw error || new Error('Gagal mengirim pesan.');
  return mapChatMessageRow(data as Record<string, unknown>);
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
      (payload) => {
        if (payload.new) {
          onInsert(mapChatMessageRow(payload.new as Record<string, unknown>));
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

export async function fetchReportComments(reportId: string): Promise<ReportCommentItem[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('report_comments')
    .select('id, report_id, author_id, author_name, is_reporter, body, created_at')
    .eq('report_id', reportId)
    .order('created_at', { ascending: true })
    .limit(100);

  if (error) throw error;
  return ((data || []) as Record<string, unknown>[]).map(mapCommentRow);
}

export async function fetchAllCommentsAdmin(limit = 80): Promise<ReportCommentItem[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('report_comments')
    .select('id, report_id, author_id, author_name, is_reporter, body, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return ((data || []) as Record<string, unknown>[]).map(mapCommentRow);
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

  const { data, error } = await client
    .from('report_comments')
    .insert({
      id: generateSafeId('cmt'),
      report_id: reportId,
      author_id: profile.uid,
      author_name: clampString(
        profile.displayName || 'Mahasiswa UNG',
        BLUEPRINT_LIMITS.MAX_DISPLAY_NAME_LENGTH
      ),
      body: cleanBody,
    })
    .select('id, report_id, author_id, author_name, is_reporter, body, created_at')
    .single();

  if (error || !data) throw error || new Error('Gagal mengirim komentar.');
  return mapCommentRow(data as Record<string, unknown>);
}

export async function deleteReportComment(commentId: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.from('report_comments').delete().eq('id', commentId);
  if (error) throw error;
}

export function subscribeReportComments(
  reportId: string,
  onInsert: (comment: ReportCommentItem) => void,
  onDelete: (id: string) => void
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

export async function fetchDirectMessages(threadId: string): Promise<DirectMessageItem[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('direct_messages')
    .select('id, thread_id, sender_id, sender_name, body, created_at')
    .eq('thread_id', threadId)
    .order('created_at', { ascending: true })
    .limit(120);

  if (error) throw error;
  return ((data || []) as Record<string, unknown>[]).map(mapDirectMessageRow);
}

export async function sendDirectMessage(
  threadId: string,
  body: string,
  profile: UserProfile
): Promise<DirectMessageItem> {
  const client = requireSupabaseClient();
  const cleanBody = clampString(body, BLUEPRINT_LIMITS.MAX_DIRECT_MESSAGE_LENGTH);
  if (!cleanBody) {
    throw new Error('Pesan tidak boleh kosong.');
  }

  const { data, error } = await client
    .from('direct_messages')
    .insert({
      id: generateSafeId('dmsg'),
      thread_id: threadId,
      sender_id: profile.uid,
      sender_name: clampString(
        profile.displayName || 'Mahasiswa UNG',
        BLUEPRINT_LIMITS.MAX_DISPLAY_NAME_LENGTH
      ),
      body: cleanBody,
    })
    .select('id, thread_id, sender_id, sender_name, body, created_at')
    .single();

  if (error || !data) throw error || new Error('Gagal mengirim pesan langsung.');
  return mapDirectMessageRow(data as Record<string, unknown>);
}

export async function deleteDirectMessage(messageId: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.from('direct_messages').delete().eq('id', messageId);
  if (error) throw error;
}

export function subscribeDirectMessages(
  threadId: string,
  onInsert: (msg: DirectMessageItem) => void,
  onDelete: (id: string) => void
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
      (payload) => {
        if (payload.new) {
          onInsert(mapDirectMessageRow(payload.new as Record<string, unknown>));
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
