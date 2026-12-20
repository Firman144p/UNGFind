# ERD Basis Data — UNG Find (v1.0.0)

Diagram Entity Relationship (ERD) resmi untuk basis data PostgreSQL (Supabase) **UNG Find**, mencakup seluruh tabel pada `supabase/migrations/`.

## Versi Gambar (SVG)
![ERD UNG Find](/erd-ung-find.svg)

> - **File diagrams.net / draw.io (bisa diedit penuh):** **`ERD.drawio`** — setelah di-push ke GitHub, buka langsung di **`https://app.diagrams.net/#HFirman144p%2FUNGFind%2Fmain%2FERD.drawio`**
> - **File gambar vektor (SVG):** **`public/erd-ung-find.svg`** (bisa dibuka langsung di peramban pada alamat `/erd-ung-find.svg`).

## Versi Mermaid (GitHub / Notion / mermaid.live)

```mermaid
erDiagram
    AUTH_USERS ||--o| PROFILES : "memiliki profil (1:1)"
    AUTH_USERS ||--o| ADMIN_ACCOUNTS : "terdaftar admin (1:0..1)"
    AUTH_USERS ||--o| USER_RESTRICTIONS : "dibatasi sementara (1:0..1)"
    AUTH_USERS ||--o{ REPORTS : "melaporkan (1:N)"
    AUTH_USERS ||--o{ CLAIMS : "mengajukan klaim (1:N)"
    AUTH_USERS ||--o{ REPORT_COMMENTS : "menulis komentar (1:N)"
    AUTH_USERS ||--o{ CHAT_MESSAGES : "mengirim pesan room (1:N)"
    AUTH_USERS ||--o{ DIRECT_THREADS : "pelapor / peserta (1:N)"
    AUTH_USERS ||--o{ DIRECT_MESSAGES : "mengirim DM (1:N)"
    AUTH_USERS ||--o{ CAMPUS_ANNOUNCEMENTS : "membuat pengumuman (1:N)"
    AUTH_USERS ||--o{ ADMIN_AUDIT_LOGS : "mencatat aksi admin (1:N)"

    REPORTS ||--|| REPORT_PRIVATE_DETAILS : "detail privat (1:1)"
    REPORTS ||--o{ CLAIMS : "menerima klaim (1:N)"
    REPORTS ||--o{ REPORT_COMMENTS : "memiliki komentar (1:N)"
    REPORTS ||--o{ DIRECT_THREADS : "memiliki thread DM (1:N)"

    DIRECT_THREADS ||--o{ DIRECT_MESSAGES : "berisi pesan DM (1:N)"

    AUTH_USERS {
        uuid id PK
        text email
        timestamptz email_confirmed_at
    }

    PROFILES {
        uuid id PK, FK
        text email UK
        text display_name
        text affiliation "student | lecturer | staff"
        text role "member | admin"
        timestamptz created_at
        timestamptz updated_at
    }

    ADMIN_ACCOUNTS {
        uuid user_id PK, FK
        text granted_by
        text notes
        timestamptz created_at
    }

    USER_RESTRICTIONS {
        uuid user_id PK, FK
        text reason
        timestamptz blocked_until
        uuid blocked_by FK
        text blocked_by_email
        timestamptz created_at
        timestamptz updated_at
    }

    REPORTS {
        text id PK
        text case_code UK
        text type "Lost | Found"
        text status
        text title
        text category
        text description
        text location
        text campus_area "Kampus 1-4 | Lainnya"
        text incident_date
        text incident_time
        text image_path
        text admin_note
        text handover_date
        uuid reviewed_by FK
        uuid resolved_by FK
        uuid reporter_id FK
        timestamptz created_at
        timestamptz updated_at
    }

    REPORT_PRIVATE_DETAILS {
        text report_id PK, FK
        uuid reporter_id FK
        text reporter_name
        text reporter_email
        text private_notes
        timestamptz created_at
        timestamptz updated_at
    }

    CLAIMS {
        text id PK
        text claim_code UK
        text report_id FK
        text report_title
        text report_type "Found"
        text case_code
        uuid claimant_id FK
        text claimant_name
        text claimant_email
        text evidence
        text last_seen_context
        text status
        text pickup_code UK
        timestamptz pickup_code_verified_at
        text admin_note
        text handover_date
        uuid reviewed_by FK
        uuid handover_recorded_by FK
        timestamptz created_at
        timestamptz updated_at
    }

    REPORT_COMMENTS {
        text id PK
        text report_id FK
        uuid author_id FK
        text author_name
        boolean is_reporter
        boolean is_pinned
        text body
        timestamptz created_at
    }

    CHAT_MESSAGES {
        text id PK
        text room_id "umum | barang-hilang | barang-temuan"
        uuid sender_id FK
        text sender_name
        text sender_affiliation
        text body
        text image_path
        text reply_to_id
        text reply_to_sender
        text reply_to_preview
        timestamptz created_at
    }

    DIRECT_THREADS {
        text id PK
        text report_id FK
        text report_title
        text case_code
        uuid reporter_id FK
        uuid participant_id FK
        text participant_name
        text last_message_preview
        timestamptz last_message_at
        timestamptz created_at
    }

    DIRECT_MESSAGES {
        text id PK
        text thread_id FK
        uuid sender_id FK
        text sender_name
        text body
        text image_path
        text reply_to_id
        text reply_to_sender
        text reply_to_preview
        timestamptz read_at
        timestamptz created_at
    }

    CAMPUS_ANNOUNCEMENTS {
        text id PK
        text title
        text body
        text severity "info | warning | urgent"
        boolean is_active
        timestamptz expires_at
        uuid created_by FK
        text created_by_email
        timestamptz created_at
        timestamptz updated_at
    }

    ADMIN_AUDIT_LOGS {
        bigserial id PK
        uuid actor_id FK
        text actor_email
        text action_type
        text target_type "report | claim"
        text target_id
        text previous_status
        text new_status
        text note
        text handover_date
        timestamptz created_at
    }
```

## Ringkasan Relasi
| Tabel Asal | Relasi | Tabel Tujuan | Keterangan |
|---|---|---|---|
| `auth.users` | 1 : 1 | `profiles` | Menyimpan nama, email unik, peran, dan afiliasi (dikunci dari perubahan mandiri oleh pengguna). |
| `auth.users` | 1 : 0..1 | `admin_accounts` | Daftar putih (allowlist) administrator resmi yang dikelola server. |
| `auth.users` | 1 : 0..1 | `user_restrictions` | Pembatasan sementara bagi akun yang melanggar aturan. |
| `auth.users` | 1 : N | `reports` | Pengguna dapat membuat banyak laporan hilang/ditemukan. |
| `reports` | 1 : 1 | `report_private_details` | Memisahkan email pelapor & catatan verifikasi rahasia dari data publik. |
| `reports` | 1 : N | `claims` | Klaim kepemilikan khusus barang temuan dengan `pickup_code` (QR) unik. |
| `reports` | 1 : N | `report_comments` | Komentar publik pada setiap laporan (mendukung sematan komentar penting). |
| `reports` | 1 : N | `direct_threads` | Percakapan privat unik per pasangan `(report_id, participant_id)`. |
| `direct_threads` | 1 : N | `direct_messages` | Isi pesan chat privat beserta foto, kutipan balasan, dan status sudah dibaca. |
| `auth.users` | 1 : N | `chat_messages` | Pesan pada 3 saluran Room Chat kampus (`sender_affiliation` ditetapkan server). |
| `auth.users` | 1 : N | `campus_announcements` | Pengumuman resmi kampus di halaman beranda oleh administrator. |
| `auth.users` | 1 : N | `admin_audit_logs` | Log riwayat tindakan admin yang bersifat imutabel. |
