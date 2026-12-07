export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      ai_logs: {
        Row: {
          cache_read_tokens: number | null
          client_request_id: string | null
          company_id: string
          confirmed_entities: Json | null
          created_at: string
          edit_fields: string[] | null
          id: string
          input_tokens: number | null
          kind: Database["public"]["Enums"]["ai_log_kind"]
          latency_ms: number | null
          model: string
          output_tokens: number | null
          parse_ms: number | null
          parsed_entities: Json | null
          provider: string
          raw_response: Json | null
          request_id: string | null
          source: Database["public"]["Enums"]["ai_source"] | null
          status: string
          stt_ms: number | null
          tool_calls: Json | null
          transcript: string | null
          user_id: string
          was_edited: boolean | null
        }
        Insert: {
          cache_read_tokens?: number | null
          client_request_id?: string | null
          company_id: string
          confirmed_entities?: Json | null
          created_at?: string
          edit_fields?: string[] | null
          id?: string
          input_tokens?: number | null
          kind: Database["public"]["Enums"]["ai_log_kind"]
          latency_ms?: number | null
          model: string
          output_tokens?: number | null
          parse_ms?: number | null
          parsed_entities?: Json | null
          provider: string
          raw_response?: Json | null
          request_id?: string | null
          source?: Database["public"]["Enums"]["ai_source"] | null
          status: string
          stt_ms?: number | null
          tool_calls?: Json | null
          transcript?: string | null
          user_id: string
          was_edited?: boolean | null
        }
        Update: {
          cache_read_tokens?: number | null
          client_request_id?: string | null
          company_id?: string
          confirmed_entities?: Json | null
          created_at?: string
          edit_fields?: string[] | null
          id?: string
          input_tokens?: number | null
          kind?: Database["public"]["Enums"]["ai_log_kind"]
          latency_ms?: number | null
          model?: string
          output_tokens?: number | null
          parse_ms?: number | null
          parsed_entities?: Json | null
          provider?: string
          raw_response?: Json | null
          request_id?: string | null
          source?: Database["public"]["Enums"]["ai_source"] | null
          status?: string
          stt_ms?: number | null
          tool_calls?: Json | null
          transcript?: string | null
          user_id?: string
          was_edited?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_logs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      announcement_acks: {
        Row: {
          announcement_id: string
          created_at: string
          user_id: string
        }
        Insert: {
          announcement_id: string
          created_at?: string
          user_id: string
        }
        Update: {
          announcement_id?: string
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcement_acks_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcement_acks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          audio_path: string | null
          author_id: string
          company_id: string
          created_at: string
          id: string
          transcript: string
        }
        Insert: {
          audio_path?: string | null
          author_id: string
          company_id: string
          created_at?: string
          id?: string
          transcript: string
        }
        Update: {
          audio_path?: string | null
          author_id?: string
          company_id?: string
          created_at?: string
          id?: string
          transcript?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          created_at: string
          id: string
          name: string
          settings: Json
          slug: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          settings?: Json
          slug?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          settings?: Json
          slug?: string | null
        }
        Relationships: []
      }
      daily_reports: {
        Row: {
          arrived_at: string | null
          changed_after_check_at: string | null
          checked_at: string | null
          checked_by: string | null
          client_request_id: string | null
          company_id: string
          created_at: string
          excused_at: string | null
          excused_by: string | null
          excused_reason: string | null
          id: string
          left_at: string | null
          report_date: string
          seen_at: string | null
          seen_by: string | null
          status: string
          submitted_at: string | null
          summary: string | null
          tasks: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          arrived_at?: string | null
          changed_after_check_at?: string | null
          checked_at?: string | null
          checked_by?: string | null
          client_request_id?: string | null
          company_id: string
          created_at?: string
          excused_at?: string | null
          excused_by?: string | null
          excused_reason?: string | null
          id?: string
          left_at?: string | null
          report_date: string
          seen_at?: string | null
          seen_by?: string | null
          status: string
          submitted_at?: string | null
          summary?: string | null
          tasks?: Json
          updated_at?: string
          user_id: string
        }
        Update: {
          arrived_at?: string | null
          changed_after_check_at?: string | null
          checked_at?: string | null
          checked_by?: string | null
          client_request_id?: string | null
          company_id?: string
          created_at?: string
          excused_at?: string | null
          excused_by?: string | null
          excused_reason?: string | null
          id?: string
          left_at?: string | null
          report_date?: string
          seen_at?: string | null
          seen_by?: string | null
          status?: string
          submitted_at?: string | null
          summary?: string | null
          tasks?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_reports_checked_by_fkey"
            columns: ["checked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reports_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reports_excused_by_fkey"
            columns: ["excused_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reports_seen_by_fkey"
            columns: ["seen_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_reports_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          company_id: string
          created_at: string
          head_id: string | null
          id: string
          name: string
          parent_id: string | null
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          head_id?: string | null
          id?: string
          name: string
          parent_id?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          head_id?: string | null
          id?: string
          name?: string
          parent_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "departments_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departments_head_id_fkey"
            columns: ["head_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      errands: {
        Row: {
          accepted_at: string | null
          answer: string | null
          answered_at: string | null
          asked_at: string | null
          audio_path: string | null
          author_id: string
          claimed_by: string | null
          client_request_id: string | null
          company_id: string
          created_at: string
          decline_reason: string | null
          done_at: string | null
          due_at: string | null
          due_reminded_at: string | null
          escalated_at: string | null
          eta_at: string | null
          id: string
          inbox_item_id: string | null
          kind: string
          label: string
          note: string | null
          nudged_at: string | null
          question: string | null
          result: string | null
          source_transcript: string | null
          status: Database["public"]["Enums"]["errand_status"]
          thanked_at: string | null
          until_at: string | null
          updated_at: string
          urgent: boolean
        }
        Insert: {
          accepted_at?: string | null
          answer?: string | null
          answered_at?: string | null
          asked_at?: string | null
          audio_path?: string | null
          author_id: string
          claimed_by?: string | null
          client_request_id?: string | null
          company_id: string
          created_at?: string
          decline_reason?: string | null
          done_at?: string | null
          due_at?: string | null
          due_reminded_at?: string | null
          escalated_at?: string | null
          eta_at?: string | null
          id?: string
          inbox_item_id?: string | null
          kind: string
          label: string
          note?: string | null
          nudged_at?: string | null
          question?: string | null
          result?: string | null
          source_transcript?: string | null
          status?: Database["public"]["Enums"]["errand_status"]
          thanked_at?: string | null
          until_at?: string | null
          updated_at?: string
          urgent?: boolean
        }
        Update: {
          accepted_at?: string | null
          answer?: string | null
          answered_at?: string | null
          asked_at?: string | null
          audio_path?: string | null
          author_id?: string
          claimed_by?: string | null
          client_request_id?: string | null
          company_id?: string
          created_at?: string
          decline_reason?: string | null
          done_at?: string | null
          due_at?: string | null
          due_reminded_at?: string | null
          escalated_at?: string | null
          eta_at?: string | null
          id?: string
          inbox_item_id?: string | null
          kind?: string
          label?: string
          note?: string | null
          nudged_at?: string | null
          question?: string | null
          result?: string | null
          source_transcript?: string | null
          status?: Database["public"]["Enums"]["errand_status"]
          thanked_at?: string | null
          until_at?: string | null
          updated_at?: string
          urgent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "errands_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "errands_claimed_by_fkey"
            columns: ["claimed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "errands_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "errands_inbox_item_id_fkey"
            columns: ["inbox_item_id"]
            isOneToOne: false
            referencedRelation: "inbox_items"
            referencedColumns: ["id"]
          },
        ]
      }
      ether_events: {
        Row: {
          actor_id: string | null
          amount: number | null
          company_id: string
          created_at: string
          icon: string | null
          id: string
          kind: string
          order_id: string | null
          title: string
          transaction_id: string | null
          user_id: string
        }
        Insert: {
          actor_id?: string | null
          amount?: number | null
          company_id: string
          created_at?: string
          icon?: string | null
          id?: string
          kind: string
          order_id?: string | null
          title: string
          transaction_id?: string | null
          user_id: string
        }
        Update: {
          actor_id?: string | null
          amount?: number | null
          company_id?: string
          created_at?: string
          icon?: string | null
          id?: string
          kind?: string
          order_id?: string | null
          title?: string
          transaction_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ether_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ether_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ether_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ether_events_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "point_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ether_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      event_participants: {
        Row: {
          added_by: string | null
          created_at: string
          event_id: string
          reason: string | null
          responded_at: string | null
          status: string
          user_id: string
        }
        Insert: {
          added_by?: string | null
          created_at?: string
          event_id: string
          reason?: string | null
          responded_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          event_id?: string
          reason?: string | null
          responded_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_participants_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_participants_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          audio_path: string | null
          author_id: string
          body: string | null
          cancelled_at: string | null
          company_id: string
          created_at: string
          ends_at: string | null
          everyone: boolean
          id: string
          inbox_item_id: string | null
          location: string | null
          private: boolean
          recurrence_on: string | null
          recurrence_rule_id: string | null
          remind_before_min: number
          reminded_at: string | null
          request_id: string | null
          set_by: string | null
          source_transcript: string | null
          starts_at: string
          title: string
          updated_at: string
        }
        Insert: {
          audio_path?: string | null
          author_id: string
          body?: string | null
          cancelled_at?: string | null
          company_id: string
          created_at?: string
          ends_at?: string | null
          everyone?: boolean
          id?: string
          inbox_item_id?: string | null
          location?: string | null
          private?: boolean
          recurrence_on?: string | null
          recurrence_rule_id?: string | null
          remind_before_min?: number
          reminded_at?: string | null
          request_id?: string | null
          set_by?: string | null
          source_transcript?: string | null
          starts_at: string
          title: string
          updated_at?: string
        }
        Update: {
          audio_path?: string | null
          author_id?: string
          body?: string | null
          cancelled_at?: string | null
          company_id?: string
          created_at?: string
          ends_at?: string | null
          everyone?: boolean
          id?: string
          inbox_item_id?: string | null
          location?: string | null
          private?: boolean
          recurrence_on?: string | null
          recurrence_rule_id?: string | null
          remind_before_min?: number
          reminded_at?: string | null
          request_id?: string | null
          set_by?: string | null
          source_transcript?: string | null
          starts_at?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_inbox_item_id_fkey"
            columns: ["inbox_item_id"]
            isOneToOne: false
            referencedRelation: "inbox_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_recurrence_rule_id_fkey"
            columns: ["recurrence_rule_id"]
            isOneToOne: false
            referencedRelation: "recurrence_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_set_by_fkey"
            columns: ["set_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      inbox_items: {
        Row: {
          audio_path: string | null
          client_request_id: string | null
          company_id: string
          created_at: string
          entities: Json | null
          id: string
          recorded_at: string | null
          status: Database["public"]["Enums"]["inbox_status"]
          transcript: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          audio_path?: string | null
          client_request_id?: string | null
          company_id: string
          created_at?: string
          entities?: Json | null
          id?: string
          recorded_at?: string | null
          status?: Database["public"]["Enums"]["inbox_status"]
          transcript?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          audio_path?: string | null
          client_request_id?: string | null
          company_id?: string
          created_at?: string
          entities?: Json | null
          id?: string
          recorded_at?: string | null
          status?: Database["public"]["Enums"]["inbox_status"]
          transcript?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inbox_items_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inbox_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ingest_batches: {
        Row: {
          client_request_id: string
          company_id: string
          created_at: string
          id: string
          result: Json
          user_id: string
        }
        Insert: {
          client_request_id: string
          company_id: string
          created_at?: string
          id?: string
          result?: Json
          user_id: string
        }
        Update: {
          client_request_id?: string
          company_id?: string
          created_at?: string
          id?: string
          result?: Json
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ingest_batches_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ingest_batches_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      login_attempts: {
        Row: {
          at: string
          device: string | null
          id: number
          ip_hash: string
          ok: boolean
        }
        Insert: {
          at?: string
          device?: string | null
          id?: never
          ip_hash: string
          ok: boolean
        }
        Update: {
          at?: string
          device?: string | null
          id?: never
          ip_hash?: string
          ok?: boolean
        }
        Relationships: []
      }
      login_codes: {
        Row: {
          cancelled_at: string | null
          code_hash: string
          company_id: string
          expires_at: string
          id: string
          issue_request_id: string | null
          issued_at: string
          issued_by: string | null
          redeem_request_id: string | null
          used_at: string | null
          used_device: string | null
          user_id: string
        }
        Insert: {
          cancelled_at?: string | null
          code_hash: string
          company_id: string
          expires_at: string
          id?: string
          issue_request_id?: string | null
          issued_at?: string
          issued_by?: string | null
          redeem_request_id?: string | null
          used_at?: string | null
          used_device?: string | null
          user_id: string
        }
        Update: {
          cancelled_at?: string | null
          code_hash?: string
          company_id?: string
          expires_at?: string
          id?: string
          issue_request_id?: string | null
          issued_at?: string
          issued_by?: string | null
          redeem_request_id?: string | null
          used_at?: string | null
          used_device?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "login_codes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "login_codes_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "login_codes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mind_boards: {
        Row: {
          client_request_id: string | null
          company_id: string
          created_at: string
          deleted_at: string | null
          finished_at: string | null
          id: string
          pinned_at: string | null
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          client_request_id?: string | null
          company_id: string
          created_at?: string
          deleted_at?: string | null
          finished_at?: string | null
          id?: string
          pinned_at?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          client_request_id?: string | null
          company_id?: string
          created_at?: string
          deleted_at?: string | null
          finished_at?: string | null
          id?: string
          pinned_at?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mind_boards_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mind_boards_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          audio_path: string | null
          board_id: string | null
          client_request_id: string | null
          company_id: string
          converted_announcement_id: string | null
          converted_at: string | null
          converted_task_id: string | null
          created_at: string
          deleted_at: string | null
          done_at: string | null
          id: string
          inbox_item_id: string | null
          parent_id: string | null
          pinned: boolean
          position: number | null
          raw_transcript: string | null
          remind_at: string | null
          reminded_at: string | null
          sketch: Json | null
          text: string
          updated_at: string
          user_id: string
        }
        Insert: {
          audio_path?: string | null
          board_id?: string | null
          client_request_id?: string | null
          company_id: string
          converted_announcement_id?: string | null
          converted_at?: string | null
          converted_task_id?: string | null
          created_at?: string
          deleted_at?: string | null
          done_at?: string | null
          id?: string
          inbox_item_id?: string | null
          parent_id?: string | null
          pinned?: boolean
          position?: number | null
          raw_transcript?: string | null
          remind_at?: string | null
          reminded_at?: string | null
          sketch?: Json | null
          text: string
          updated_at?: string
          user_id: string
        }
        Update: {
          audio_path?: string | null
          board_id?: string | null
          client_request_id?: string | null
          company_id?: string
          converted_announcement_id?: string | null
          converted_at?: string | null
          converted_task_id?: string | null
          created_at?: string
          deleted_at?: string | null
          done_at?: string | null
          id?: string
          inbox_item_id?: string | null
          parent_id?: string | null
          pinned?: boolean
          position?: number | null
          raw_transcript?: string | null
          remind_at?: string | null
          reminded_at?: string | null
          sketch?: Json | null
          text?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notes_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "mind_boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_converted_announcement_id_fkey"
            columns: ["converted_announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_converted_task_id_fkey"
            columns: ["converted_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_inbox_item_id_fkey"
            columns: ["inbox_item_id"]
            isOneToOne: false
            referencedRelation: "inbox_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_deliveries: {
        Row: {
          acted_at: string | null
          attempts: number
          category: string | null
          channel: Database["public"]["Enums"]["delivery_channel"]
          claimed_at: string | null
          company_id: string
          created_at: string
          deliver_after: string
          digest_id: string | null
          event_kind: string
          held: string | null
          id: string
          last_error: string | null
          meta: Json
          mode: string
          private: boolean
          seen_at: string | null
          sent_at: string | null
          silent: boolean
          status: Database["public"]["Enums"]["delivery_status"]
          task_id: string | null
          tier: number
          user_id: string
        }
        Insert: {
          acted_at?: string | null
          attempts?: number
          category?: string | null
          channel?: Database["public"]["Enums"]["delivery_channel"]
          claimed_at?: string | null
          company_id: string
          created_at?: string
          deliver_after?: string
          digest_id?: string | null
          event_kind: string
          held?: string | null
          id?: string
          last_error?: string | null
          meta?: Json
          mode?: string
          private?: boolean
          seen_at?: string | null
          sent_at?: string | null
          silent?: boolean
          status?: Database["public"]["Enums"]["delivery_status"]
          task_id?: string | null
          tier?: number
          user_id: string
        }
        Update: {
          acted_at?: string | null
          attempts?: number
          category?: string | null
          channel?: Database["public"]["Enums"]["delivery_channel"]
          claimed_at?: string | null
          company_id?: string
          created_at?: string
          deliver_after?: string
          digest_id?: string | null
          event_kind?: string
          held?: string | null
          id?: string
          last_error?: string | null
          meta?: Json
          mode?: string
          private?: boolean
          seen_at?: string | null
          sent_at?: string | null
          silent?: boolean
          status?: Database["public"]["Enums"]["delivery_status"]
          task_id?: string | null
          tier?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_deliveries_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_deliveries_digest_id_fkey"
            columns: ["digest_id"]
            isOneToOne: false
            referencedRelation: "notification_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_deliveries_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_deliveries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_prefs: {
        Row: {
          company_id: string
          prefs: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          company_id: string
          prefs?: Json
          updated_at?: string
          user_id: string
        }
        Update: {
          company_id?: string
          prefs?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_prefs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_prefs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          approved_at: string | null
          company_id: string
          created_at: string
          delivered_at: string | null
          id: string
          item_id: string
          price: number
          status: Database["public"]["Enums"]["order_status"]
          stock_reserved: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          approved_at?: string | null
          company_id: string
          created_at?: string
          delivered_at?: string | null
          id?: string
          item_id: string
          price: number
          status?: Database["public"]["Enums"]["order_status"]
          stock_reserved?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          approved_at?: string | null
          company_id?: string
          created_at?: string
          delivered_at?: string | null
          id?: string
          item_id?: string
          price?: number
          status?: Database["public"]["Enums"]["order_status"]
          stock_reserved?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "shop_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      point_disputes: {
        Row: {
          answer: string | null
          company_id: string
          created_at: string
          id: string
          refund_id: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          text: string
          transaction_id: string
          user_id: string
        }
        Insert: {
          answer?: string | null
          company_id: string
          created_at?: string
          id?: string
          refund_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          text: string
          transaction_id: string
          user_id: string
        }
        Update: {
          answer?: string | null
          company_id?: string
          created_at?: string
          id?: string
          refund_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          text?: string
          transaction_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "point_disputes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_disputes_refund_id_fkey"
            columns: ["refund_id"]
            isOneToOne: false
            referencedRelation: "point_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_disputes_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_disputes_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: true
            referencedRelation: "point_transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_disputes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      point_transactions: {
        Row: {
          actor_id: string | null
          amount: number
          company_id: string
          created_at: string
          daily_report_id: string | null
          id: string
          order_id: string | null
          quiet: boolean
          reaction_task_id: string | null
          reason: string
          rule_code: string | null
          source: Database["public"]["Enums"]["point_source"]
          task_id: string | null
          user_id: string
        }
        Insert: {
          actor_id?: string | null
          amount: number
          company_id: string
          created_at?: string
          daily_report_id?: string | null
          id?: string
          order_id?: string | null
          quiet?: boolean
          reaction_task_id?: string | null
          reason: string
          rule_code?: string | null
          source: Database["public"]["Enums"]["point_source"]
          task_id?: string | null
          user_id: string
        }
        Update: {
          actor_id?: string | null
          amount?: number
          company_id?: string
          created_at?: string
          daily_report_id?: string | null
          id?: string
          order_id?: string | null
          quiet?: boolean
          reaction_task_id?: string | null
          reason?: string
          rule_code?: string | null
          source?: Database["public"]["Enums"]["point_source"]
          task_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "point_transactions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_transactions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_transactions_daily_report_id_fkey"
            columns: ["daily_report_id"]
            isOneToOne: false
            referencedRelation: "daily_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_transactions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_transactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_phones: {
        Row: {
          company_id: string
          phone: string
          user_id: string
        }
        Insert: {
          company_id: string
          phone: string
          user_id: string
        }
        Update: {
          company_id?: string
          phone?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_phones_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profile_phones_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          aliases: string[]
          availability: Database["public"]["Enums"]["availability_t"]
          avatar_url: string | null
          away_until: string | null
          client_request_id: string | null
          company_id: string
          created_at: string
          department_id: string | null
          full_name: string
          id: string
          is_active: boolean
          manager_id: string | null
          position: string | null
          role: Database["public"]["Enums"]["user_role"]
          settings: Json
          streak_count: number
          streak_updated_at: string | null
          telegram_chat_id: number | null
        }
        Insert: {
          aliases?: string[]
          availability?: Database["public"]["Enums"]["availability_t"]
          avatar_url?: string | null
          away_until?: string | null
          client_request_id?: string | null
          company_id: string
          created_at?: string
          department_id?: string | null
          full_name: string
          id: string
          is_active?: boolean
          manager_id?: string | null
          position?: string | null
          role: Database["public"]["Enums"]["user_role"]
          settings?: Json
          streak_count?: number
          streak_updated_at?: string | null
          telegram_chat_id?: number | null
        }
        Update: {
          aliases?: string[]
          availability?: Database["public"]["Enums"]["availability_t"]
          avatar_url?: string | null
          away_until?: string | null
          client_request_id?: string | null
          company_id?: string
          created_at?: string
          department_id?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          manager_id?: string | null
          position?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          settings?: Json
          streak_count?: number
          streak_updated_at?: string | null
          telegram_chat_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          company_id: string
          created_at: string
          enabled: boolean
          endpoint: string
          id: string
          label: string | null
          last_error: string | null
          last_error_at: string | null
          last_ok_at: string | null
          p256dh: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth: string
          company_id: string
          created_at?: string
          enabled?: boolean
          endpoint: string
          id?: string
          label?: string | null
          last_error?: string | null
          last_error_at?: string | null
          last_ok_at?: string | null
          p256dh: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          company_id?: string
          created_at?: string
          enabled?: boolean
          endpoint?: string
          id?: string
          label?: string | null
          last_error?: string | null
          last_error_at?: string | null
          last_ok_at?: string | null
          p256dh?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recurrence_rules: {
        Row: {
          anchor_on: string | null
          assignee_id: string | null
          at_time: string
          author_id: string
          body: string | null
          company_id: string
          created_at: string
          duration_min: number | null
          every: string
          everyone: boolean
          id: string
          interval_n: number
          is_active: boolean
          last_on: string | null
          location: string | null
          month_day: number
          next_on: string | null
          next_run_at: string | null
          participant_ids: string[]
          priority: Database["public"]["Enums"]["task_priority"]
          private: boolean
          remind_before_min: number
          rrule: string | null
          source_audio_path: string | null
          source_transcript: string | null
          stopped_reason: string | null
          target: string
          title: string
          updated_at: string
          weekdays: number[]
        }
        Insert: {
          anchor_on?: string | null
          assignee_id?: string | null
          at_time?: string
          author_id: string
          body?: string | null
          company_id: string
          created_at?: string
          duration_min?: number | null
          every?: string
          everyone?: boolean
          id?: string
          interval_n?: number
          is_active?: boolean
          last_on?: string | null
          location?: string | null
          month_day?: number
          next_on?: string | null
          next_run_at?: string | null
          participant_ids?: string[]
          priority?: Database["public"]["Enums"]["task_priority"]
          private?: boolean
          remind_before_min?: number
          rrule?: string | null
          source_audio_path?: string | null
          source_transcript?: string | null
          stopped_reason?: string | null
          target?: string
          title: string
          updated_at?: string
          weekdays?: number[]
        }
        Update: {
          anchor_on?: string | null
          assignee_id?: string | null
          at_time?: string
          author_id?: string
          body?: string | null
          company_id?: string
          created_at?: string
          duration_min?: number | null
          every?: string
          everyone?: boolean
          id?: string
          interval_n?: number
          is_active?: boolean
          last_on?: string | null
          location?: string | null
          month_day?: number
          next_on?: string | null
          next_run_at?: string | null
          participant_ids?: string[]
          priority?: Database["public"]["Enums"]["task_priority"]
          private?: boolean
          remind_before_min?: number
          rrule?: string | null
          source_audio_path?: string | null
          source_transcript?: string | null
          stopped_reason?: string | null
          target?: string
          title?: string
          updated_at?: string
          weekdays?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "recurrence_rules_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurrence_rules_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurrence_rules_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      reminders: {
        Row: {
          company_id: string
          created_at: string
          id: string
          remind_at: string | null
          sent: boolean
          text: string
          user_id: string
        }
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          remind_at?: string | null
          sent?: boolean
          text: string
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          remind_at?: string | null
          sent?: boolean
          text?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reminders_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_items: {
        Row: {
          company_id: string
          created_at: string
          description: string | null
          icon: string | null
          id: string
          is_active: boolean
          photo_path: string | null
          price: number
          sort: number
          stock: number | null
          title: string
          updated_at: string
        }
        Insert: {
          company_id: string
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          photo_path?: string | null
          price: number
          sort?: number
          stock?: number | null
          title: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          photo_path?: string | null
          price?: number
          sort?: number
          stock?: number | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_items_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      task_messages: {
        Row: {
          company_id: string
          content: string | null
          created_at: string
          file_path: string | null
          id: string
          meta: Json
          sender_id: string
          seq: number
          task_id: string
          type: Database["public"]["Enums"]["message_type"]
        }
        Insert: {
          company_id: string
          content?: string | null
          created_at?: string
          file_path?: string | null
          id?: string
          meta?: Json
          sender_id: string
          seq?: number
          task_id: string
          type: Database["public"]["Enums"]["message_type"]
        }
        Update: {
          company_id?: string
          content?: string | null
          created_at?: string
          file_path?: string | null
          id?: string
          meta?: Json
          sender_id?: string
          seq?: number
          task_id?: string
          type?: Database["public"]["Enums"]["message_type"]
        }
        Relationships: [
          {
            foreignKeyName: "task_messages_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_messages_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_pass_marks: {
        Row: {
          assignee_id: string
          kind: string
          new_task_id: string
          task_id: string
          txid: number
          user_id: string
        }
        Insert: {
          assignee_id: string
          kind?: string
          new_task_id: string
          task_id: string
          txid?: number
          user_id: string
        }
        Update: {
          assignee_id?: string
          kind?: string
          new_task_id?: string
          task_id?: string
          txid?: number
          user_id?: string
        }
        Relationships: []
      }
      task_reactions: {
        Row: {
          author_id: string
          code: string
          company_id: string
          created_at: string
          doer_id: string | null
          doer_task_id: string | null
          task_id: string
          updated_at: string
        }
        Insert: {
          author_id: string
          code: string
          company_id: string
          created_at?: string
          doer_id?: string | null
          doer_task_id?: string | null
          task_id: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          code?: string
          company_id?: string
          created_at?: string
          doer_id?: string | null
          doer_task_id?: string | null
          task_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_reactions_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_reactions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_reactions_doer_task_id_fkey"
            columns: ["doer_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_reactions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_reads: {
        Row: {
          company_id: string
          last_seq: number
          seen_at: string
          task_id: string
          user_id: string
        }
        Insert: {
          company_id: string
          last_seq?: number
          seen_at?: string
          task_id: string
          user_id: string
        }
        Update: {
          company_id?: string
          last_seq?: number
          seen_at?: string
          task_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_reads_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_reads_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_reads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          accepted_at: string | null
          assignee_id: string
          author_id: string
          body: string | null
          closed_at: string | null
          company_id: string
          completed_at: string | null
          created_at: string
          deadline: string | null
          delegated_from: string | null
          department_id: string | null
          group_id: string | null
          id: string
          late_fine: boolean | null
          parent_task_id: string | null
          passed_by: string | null
          passed_to: string | null
          priority: Database["public"]["Enums"]["task_priority"]
          recurrence_on: string | null
          recurrence_rule_id: string | null
          scheduled_send_at: string | null
          source: Database["public"]["Enums"]["ai_source"] | null
          source_audio_path: string | null
          source_transcript: string | null
          status: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at: string
        }
        Insert: {
          accepted_at?: string | null
          assignee_id: string
          author_id: string
          body?: string | null
          closed_at?: string | null
          company_id: string
          completed_at?: string | null
          created_at?: string
          deadline?: string | null
          delegated_from?: string | null
          department_id?: string | null
          group_id?: string | null
          id?: string
          late_fine?: boolean | null
          parent_task_id?: string | null
          passed_by?: string | null
          passed_to?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          recurrence_on?: string | null
          recurrence_rule_id?: string | null
          scheduled_send_at?: string | null
          source?: Database["public"]["Enums"]["ai_source"] | null
          source_audio_path?: string | null
          source_transcript?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          assignee_id?: string
          author_id?: string
          body?: string | null
          closed_at?: string | null
          company_id?: string
          completed_at?: string | null
          created_at?: string
          deadline?: string | null
          delegated_from?: string | null
          department_id?: string | null
          group_id?: string | null
          id?: string
          late_fine?: boolean | null
          parent_task_id?: string | null
          passed_by?: string | null
          passed_to?: string | null
          priority?: Database["public"]["Enums"]["task_priority"]
          recurrence_on?: string | null
          recurrence_rule_id?: string | null
          scheduled_send_at?: string | null
          source?: Database["public"]["Enums"]["ai_source"] | null
          source_audio_path?: string | null
          source_transcript?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_delegated_from_fkey"
            columns: ["delegated_from"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_parent_task_id_fkey"
            columns: ["parent_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_passed_by_fkey"
            columns: ["passed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_passed_to_fkey"
            columns: ["passed_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_recurrence_rule_fk"
            columns: ["recurrence_rule_id"]
            isOneToOne: false
            referencedRelation: "recurrence_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      tv_events: {
        Row: {
          actor_id: string | null
          company_id: string
          created_at: string
          id: string
          kind: string
          payload: Json
          payload_guest: Json
          task_id: string | null
        }
        Insert: {
          actor_id?: string | null
          company_id: string
          created_at?: string
          id?: string
          kind: string
          payload?: Json
          payload_guest?: Json
          task_id?: string | null
        }
        Update: {
          actor_id?: string | null
          company_id?: string
          created_at?: string
          id?: string
          kind?: string
          payload?: Json
          payload_guest?: Json
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tv_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tv_events_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tv_events_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tv_pair_attempts: {
        Row: {
          at: string
          id: number
          ok: boolean
          user_id: string
        }
        Insert: {
          at?: string
          id?: never
          ok: boolean
          user_id: string
        }
        Update: {
          at?: string
          id?: never
          ok?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tv_pair_attempts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tv_pairings: {
        Row: {
          cancelled_at: string | null
          claimed_at: string | null
          code_hash: string
          company_id: string | null
          confirm_request_id: string | null
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          device: string | null
          expires_at: string
          id: string
          ip_hash: string
          secret_hash: string
          tv_user_id: string | null
        }
        Insert: {
          cancelled_at?: string | null
          claimed_at?: string | null
          code_hash: string
          company_id?: string | null
          confirm_request_id?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          device?: string | null
          expires_at: string
          id?: string
          ip_hash: string
          secret_hash: string
          tv_user_id?: string | null
        }
        Update: {
          cancelled_at?: string | null
          claimed_at?: string | null
          code_hash?: string
          company_id?: string | null
          confirm_request_id?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          device?: string | null
          expires_at?: string
          id?: string
          ip_hash?: string
          secret_hash?: string
          tv_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tv_pairings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tv_pairings_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tv_pairings_tv_user_id_fkey"
            columns: ["tv_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      tv_state: {
        Row: {
          applied_version: number | null
          awake_until: string | null
          board_guest: boolean
          board_id: string | null
          board_point: string | null
          board_until: string | null
          board_view: string
          calendar_view: string
          carousel: boolean
          clock_style: string
          company_id: string
          employee_id: string | null
          expires_at: string | null
          guest: boolean
          guest_until: string | null
          health: Json | null
          mode: string
          rating_view: string
          reload_requested_at: string | null
          scale: number
          scene: string
          scene_set_at: string | null
          seen_at: string | null
          task_id: string | null
          updated_at: string
          updated_by: string | null
          version: number
          week_board_id: string | null
          week_board_until: string | null
        }
        Insert: {
          applied_version?: number | null
          awake_until?: string | null
          board_guest?: boolean
          board_id?: string | null
          board_point?: string | null
          board_until?: string | null
          board_view?: string
          calendar_view?: string
          carousel?: boolean
          clock_style?: string
          company_id: string
          employee_id?: string | null
          expires_at?: string | null
          guest?: boolean
          guest_until?: string | null
          health?: Json | null
          mode?: string
          rating_view?: string
          reload_requested_at?: string | null
          scale?: number
          scene?: string
          scene_set_at?: string | null
          seen_at?: string | null
          task_id?: string | null
          updated_at?: string
          updated_by?: string | null
          version?: number
          week_board_id?: string | null
          week_board_until?: string | null
        }
        Update: {
          applied_version?: number | null
          awake_until?: string | null
          board_guest?: boolean
          board_id?: string | null
          board_point?: string | null
          board_until?: string | null
          board_view?: string
          calendar_view?: string
          carousel?: boolean
          clock_style?: string
          company_id?: string
          employee_id?: string | null
          expires_at?: string | null
          guest?: boolean
          guest_until?: string | null
          health?: Json | null
          mode?: string
          rating_view?: string
          reload_requested_at?: string | null
          scale?: number
          scene?: string
          scene_set_at?: string | null
          seen_at?: string | null
          task_id?: string | null
          updated_at?: string
          updated_by?: string | null
          version?: number
          week_board_id?: string | null
          week_board_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tv_state_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "mind_boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tv_state_board_point_fkey"
            columns: ["board_point"]
            isOneToOne: false
            referencedRelation: "notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tv_state_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tv_state_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tv_state_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tv_state_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tv_state_week_board_id_fkey"
            columns: ["week_board_id"]
            isOneToOne: false
            referencedRelation: "mind_boards"
            referencedColumns: ["id"]
          },
        ]
      }
      visits: {
        Row: {
          answered_at: string | null
          answered_by: string | null
          author_id: string
          client_request_id: string | null
          closed_at: string | null
          company_id: string
          created_at: string
          id: string
          kind: string
          note: string | null
          shown_at: string | null
          status: string
          tv_version: number | null
          updated_at: string
        }
        Insert: {
          answered_at?: string | null
          answered_by?: string | null
          author_id: string
          client_request_id?: string | null
          closed_at?: string | null
          company_id: string
          created_at?: string
          id?: string
          kind?: string
          note?: string | null
          shown_at?: string | null
          status?: string
          tv_version?: number | null
          updated_at?: string
        }
        Update: {
          answered_at?: string | null
          answered_by?: string | null
          author_id?: string
          client_request_id?: string | null
          closed_at?: string | null
          company_id?: string
          created_at?: string
          id?: string
          kind?: string
          note?: string | null
          shown_at?: string | null
          status?: string
          tv_version?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "visits_answered_by_fkey"
            columns: ["answered_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visits_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visits_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      voice_kept: {
        Row: {
          company_id: string
          created_at: string
          kept_by: string | null
          path: string
        }
        Insert: {
          company_id: string
          created_at?: string
          kept_by?: string | null
          path: string
        }
        Update: {
          company_id?: string
          created_at?: string
          kept_by?: string | null
          path?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_kept_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "voice_kept_kept_by_fkey"
            columns: ["kept_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      point_balances: {
        Row: {
          balance: number | null
          company_id: string | null
          earned_30d: number | null
          spent: number | null
          user_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "point_transactions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "point_transactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      announce_visit: {
        Args: { client_request_id?: string; p_kind?: string; p_note?: string }
        Returns: {
          answered_at: string | null
          answered_by: string | null
          author_id: string
          client_request_id: string | null
          closed_at: string | null
          company_id: string
          created_at: string
          id: string
          kind: string
          note: string | null
          shown_at: string | null
          status: string
          tv_version: number | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "visits"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      answer_deadline_request: {
        Args: { approve: boolean; client_request_id?: string; task_id: string }
        Returns: Json
      }
      answer_visit: {
        Args: { p_answer: string; p_id: string }
        Returns: {
          answered_at: string | null
          answered_by: string | null
          author_id: string
          client_request_id: string | null
          closed_at: string | null
          company_id: string
          created_at: string
          id: string
          kind: string
          note: string | null
          shown_at: string | null
          status: string
          tv_version: number | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "visits"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      auth_company_id: { Args: never; Returns: string }
      auth_role: { Args: never; Returns: string }
      auth_session_live: { Args: never; Returns: boolean }
      award_points: {
        Args: {
          client_request_id?: string
          p_amount: number
          p_public?: boolean
          p_reason: string
          p_user_id: string
        }
        Returns: Json
      }
      branch_day_events: {
        Args: { p_from: string; p_limit?: number }
        Returns: {
          created_at: string
          id: string
          kind: string
          payload: Json
          payload_guest: Json
          task_id: string
        }[]
      }
      branch_push_reach: {
        Args: never
        Returns: {
          unreachable: boolean
          user_id: string
        }[]
      }
      branch_rating: {
        Args: never
        Returns: {
          delta_vs_prev: number
          display_name: string
          is_me: boolean
          on_time_pct: number
          points: number
          rank: number
          user_id: string
        }[]
      }
      can_run_task: {
        Args: { p_task: Database["public"]["Tables"]["tasks"]["Row"] }
        Returns: boolean
      }
      can_see_event: { Args: { p_event: string }; Returns: boolean }
      cancel_shop_order: {
        Args: { client_request_id?: string; p_order_id: string }
        Returns: Json
      }
      check_daily_reports: {
        Args: { client_request_id?: string; p_ids: string[]; p_on: boolean }
        Returns: Json
      }
      claim_deliveries: {
        Args: { p_limit?: number }
        Returns: {
          acted_at: string | null
          attempts: number
          category: string | null
          channel: Database["public"]["Enums"]["delivery_channel"]
          claimed_at: string | null
          company_id: string
          created_at: string
          deliver_after: string
          digest_id: string | null
          event_kind: string
          held: string | null
          id: string
          last_error: string | null
          meta: Json
          mode: string
          private: boolean
          seen_at: string | null
          sent_at: string | null
          silent: boolean
          status: Database["public"]["Enums"]["delivery_status"]
          task_id: string | null
          tier: number
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "notification_deliveries"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      close_visit: {
        Args: { p_id: string }
        Returns: {
          answered_at: string | null
          answered_by: string | null
          author_id: string
          client_request_id: string | null
          closed_at: string | null
          company_id: string
          created_at: string
          id: string
          kind: string
          note: string | null
          shown_at: string | null
          status: string
          tv_version: number | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "visits"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      company_settings_problems: {
        Args: { p_settings: Json }
        Returns: string[]
      }
      company_settings_unsafe: { Args: { p_settings: Json }; Returns: string[] }
      confirm_voice_batch: {
        Args: { client_request_id: string; p_now?: string; payload: Json }
        Returns: Json
      }
      create_shop_order: {
        Args: { client_request_id?: string; p_item_id: string }
        Returns: Json
      }
      daily_report_branch: { Args: never; Returns: string[] }
      daily_report_checked_on: { Args: { p_settings: Json }; Returns: string }
      daily_report_clock: {
        Args: { p_default: string; p_key: string; p_settings: Json }
        Returns: string
      }
      daily_report_holiday: {
        Args: { p_day: string; p_settings: Json }
        Returns: boolean
      }
      daily_report_json: {
        Args: { p_report: Database["public"]["Tables"]["daily_reports"]["Row"] }
        Returns: Json
      }
      daily_report_on: { Args: { p_settings: Json }; Returns: boolean }
      daily_report_refund_early_fines: { Args: never; Returns: number }
      daily_report_reminders_due: { Args: { p_now?: string }; Returns: number }
      daily_report_review_json: {
        Args: { p_report: Database["public"]["Tables"]["daily_reports"]["Row"] }
        Returns: Json
      }
      daily_report_started_on: { Args: { p_settings: Json }; Returns: string }
      daily_report_state: {
        Args: {
          p_active: boolean
          p_availability: Database["public"]["Enums"]["availability_t"]
          p_day: string
          p_joined: string
          p_settings: Json
          p_status: string
          p_today: string
        }
        Returns: string
      }
      daily_report_tasks: {
        Args: { p_company: string; p_day: string; p_user: string }
        Returns: Json
      }
      daily_report_workday: {
        Args: { p_day: string; p_settings: Json }
        Returns: boolean
      }
      daily_reports_due_missed: { Args: { p_now?: string }; Returns: number }
      deadline_reminders_due: { Args: { p_now?: string }; Returns: number }
      delegate_task: {
        Args: {
          assignee_id: string
          client_request_id?: string
          new_deadline?: string
          note?: string
          task_id: string
        }
        Returns: Json
      }
      delete_department: {
        Args: { client_request_id?: string; p_id: string }
        Returns: Json
      }
      delete_event: { Args: { p_event: string }; Returns: undefined }
      delete_task: { Args: { task_id: string }; Returns: Json }
      delivery_category: {
        Args: { p_kind: string; p_meta: Json }
        Returns: string
      }
      department_tree: { Args: { p_root: string }; Returns: string[] }
      departments_overdue_days: { Args: { p_settings: Json }; Returns: number }
      departments_overview: {
        Args: { p_now?: string }
        Returns: {
          department_id: string
          direct_in_work: number
          direct_open: number
          direct_waiting: number
          in_work: number
          open: number
          overdue: number
          stale: number
          waiting: number
        }[]
      }
      departments_stale_before: {
        Args: { p_now: string; p_settings: Json }
        Returns: string
      }
      departments_stale_line: {
        Args: { p_company: string; p_now: string }
        Returns: string
      }
      director_busy: {
        Args: { p_from: string; p_to: string }
        Returns: {
          ends_at: string
          starts_at: string
        }[]
      }
      director_day_summaries_due: { Args: { p_now?: string }; Returns: number }
      director_digest_slot: {
        Args: { p_at: string; p_prefs: Json }
        Returns: string
      }
      director_digests_due: { Args: { p_now?: string }; Returns: number }
      director_meeting_until: {
        Args: { p_at: string; p_user: string }
        Returns: string
      }
      director_quiet_until: {
        Args: { p_at: string; p_prefs: Json }
        Returns: string
      }
      dispute_points: {
        Args: {
          client_request_id?: string
          p_text: string
          p_transaction: string
        }
        Returns: Json
      }
      secretary_put_event: {
        Args: {
          p_body?: string
          p_ends_at?: string
          p_everyone?: boolean
          p_for: string
          p_location?: string
          p_participant_ids?: string[]
          p_remind_before_min?: number
          p_request_id: string
          p_starts_at: string
          p_title: string
        }
        Returns: Database["public"]["Tables"]["events"]["Row"]
      }
      edit_event: {
        Args: {
          p_body?: string
          p_ends_at?: string
          p_event: string
          p_everyone?: boolean
          p_location?: string
          p_participant_ids?: string[]
          p_private?: boolean
          p_remind_before_min?: number
          p_starts_at: string
          p_title: string
        }
        Returns: {
          audio_path: string | null
          author_id: string
          body: string | null
          cancelled_at: string | null
          company_id: string
          created_at: string
          ends_at: string | null
          everyone: boolean
          id: string
          inbox_item_id: string | null
          location: string | null
          private: boolean
          recurrence_on: string | null
          recurrence_rule_id: string | null
          remind_before_min: number
          reminded_at: string | null
          request_id: string | null
          set_by: string | null
          source_transcript: string | null
          starts_at: string
          title: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "events"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      edit_task: {
        Args: {
          change_deadline?: boolean
          client_request_id?: string
          new_assignee_id?: string
          new_body?: string
          new_deadline?: string
          new_priority?: Database["public"]["Enums"]["task_priority"]
          new_title: string
          note?: string
          task_id: string
        }
        Returns: Json
      }
      employee_morning_briefs_due: { Args: { p_now?: string }; Returns: number }
      errand_answer: {
        Args: { client_request_id?: string; p_answer: string; p_id: string }
        Returns: Json
      }
      errand_ask: {
        Args: { client_request_id?: string; p_id: string; p_question: string }
        Returns: Json
      }
      errand_eta: {
        Args: { client_request_id?: string; p_id: string; p_min: number }
        Returns: Json
      }
      errand_nudge: {
        Args: { client_request_id?: string; p_id: string }
        Returns: Json
      }
      errand_recipients: {
        Args: { p_author: string; p_company: string }
        Returns: string[]
      }
      errand_remember: {
        Args: { p_crid: string; p_result: Json }
        Returns: Json
      }
      errand_replay: { Args: { p_crid: string }; Returns: Json }
      errand_result: {
        Args: { client_request_id?: string; p_id: string; p_result: string }
        Returns: Json
      }
      errands_due_escalation: { Args: { p_now?: string }; Returns: number }
      errands_due_remind: { Args: { p_now?: string }; Returns: number }
      errands_expire: { Args: { p_now?: string }; Returns: number }
      event_release: {
        Args: {
          p_event: Database["public"]["Tables"]["events"]["Row"]
          p_users: string[]
        }
        Returns: undefined
      }
      events_due_reminders: { Args: { p_now?: string }; Returns: number }
      excuse_daily_report: {
        Args: { client_request_id?: string; p_reason: string; p_report: string }
        Returns: Json
      }
      extend_task_deadline: {
        Args: {
          client_request_id?: string
          new_deadline: string
          task_id: string
        }
        Returns: Json
      }
      fn_rating: {
        Args: { p_from: string; p_to: string }
        Returns: {
          delta_vs_prev: number
          display_name: string
          is_me: boolean
          on_time_pct: number
          points: number
          rank: number
          user_id: string
        }[]
      }
      head_desk_branch_head: { Args: never; Returns: string }
      is_event_participant: { Args: { p_event: string }; Returns: boolean }
      is_event_participant_by_director: {
        Args: { p_event: string }
        Returns: boolean
      }
      issue_login_code: {
        Args: {
          p_code_hash: string
          p_issued_by: string
          p_request_id?: string
          p_ttl_seconds?: number
          p_user_id: string
        }
        Returns: Json
      }
      mark_daily_reports_seen: { Args: { p_ids: string[] }; Returns: Json }
      mark_thread_read: {
        Args: { seq: number; task_id: string }
        Returns: number
      }
      mind_board_copy: {
        Args: {
          p_client_request_id: string
          p_id: string
          p_source: string
          p_title: string
        }
        Returns: {
          client_request_id: string | null
          company_id: string
          created_at: string
          deleted_at: string | null
          finished_at: string | null
          id: string
          pinned_at: string | null
          title: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "mind_boards"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      morning_brief_body: {
        Args: {
          p_decisions?: number
          p_due: string
          p_first: string
          p_late: number
          p_meetings: number
          p_new: number
          p_rework: number
          p_today: number
        }
        Returns: string
      }
      morning_brief_on: { Args: { p_settings: Json }; Returns: boolean }
      my_daily_report: { Args: { p_date?: string }; Returns: Json }
      my_daily_report_history: {
        Args: { p_before?: string; p_limit?: number }
        Returns: Json
      }
      my_departments: { Args: never; Returns: string[] }
      next_delivery_slot: {
        Args: { p_company: string; p_now?: string }
        Returns: string
      }
      notes_due_reminders: { Args: { p_now?: string }; Returns: number }
      notes_purge_trash: { Args: { p_now?: string }; Returns: number }
      notification_deliveries_purge: {
        Args: {
          p_batch?: number
          p_keep_days?: number
          p_now?: string
          p_stale_days?: number
        }
        Returns: number
      }
      notify_hhmm: {
        Args: { p_default: string; p_value: string }
        Returns: string
      }
      notify_prefs_defaults: { Args: never; Returns: Json }
      notify_prefs_of: { Args: { p_user: string }; Returns: Json }
      notify_prefs_problems: { Args: { p_prefs: Json }; Returns: string[] }
      nudge_task: {
        Args: { client_request_id?: string; task_id: string }
        Returns: Json
      }
      ops_add_person: {
        Args: {
          p_aliases: string[]
          p_company: string
          p_full_name: string
          p_position: string
          p_role: string
          p_ticket: string
          p_user: string
        }
        Returns: undefined
      }
      ops_adjust_points: {
        Args: {
          p_amount: number
          p_company: string
          p_reason: string
          p_ticket: string
          p_user: string
        }
        Returns: Json
      }
      ops_audit_list: {
        Args: { p_before: number; p_company: string; p_limit: number }
        Returns: Json
      }
      ops_change_director: {
        Args: {
          p_company: string
          p_new: string
          p_old: string
          p_old_fate: string
          p_ticket: string
        }
        Returns: Json
      }
      ops_companies: { Args: never; Returns: Json }
      ops_company_card: { Args: { p_company: string }; Returns: Json }
      ops_company_footprint: { Args: { p_company: string }; Returns: Json }
      ops_create_company: {
        Args: { p_payload: Json; p_ticket: string }
        Returns: Json
      }
      ops_delete_task: {
        Args: { p_company: string; p_task: string; p_ticket: string }
        Returns: undefined
      }
      ops_export_begin: {
        Args: { p_company: string; p_ticket: string }
        Returns: string
      }
      ops_export_files: {
        Args: { p_export: string; p_limit: number; p_offset: number }
        Returns: Json
      }
      ops_export_finish: {
        Args: { p_counts: Json; p_export: string; p_sha256: string }
        Returns: undefined
      }
      ops_export_page:
        | {
            Args: {
              p_export: string
              p_limit: number
              p_offset: number
              p_table: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_after: Json
              p_export: string
              p_limit: number
              p_table: string
            }
            Returns: Json
          }
      ops_grant_operator: {
        Args: { p_note: string; p_user: string }
        Returns: undefined
      }
      ops_log_action: {
        Args: {
          p_action: string
          p_company: string
          p_result: Json
          p_ticket: string
        }
        Returns: undefined
      }
      ops_login_state: { Args: never; Returns: Json }
      ops_operators: { Args: never; Returns: Json }
      ops_prepare_company: { Args: { p_ticket: string }; Returns: Json }
      ops_purge_company: {
        Args: { p_company: string; p_confirm_name: string; p_ticket: string }
        Returns: Json
      }
      ops_revoke_operator: { Args: { p_user: string }; Returns: undefined }
      ops_revoke_sessions: {
        Args: { p_company: string; p_ticket: string; p_user: string }
        Returns: Json
      }
      ops_slug_free: { Args: { p_slug: string }; Returns: boolean }
      ops_storage_done: { Args: { p_ids: number[] }; Returns: undefined }
      ops_storage_left: { Args: { p_company: string }; Returns: number }
      ops_storage_next: { Args: { p_limit: number }; Returns: Json }
      ops_task_get: {
        Args: { p_company_or_null: string; p_task: string; p_ticket: string }
        Returns: Json
      }
      ops_ticket: {
        Args: {
          p_action: string
          p_client_request_id: string
          p_company: string
          p_reason: string
          p_target: Json
        }
        Returns: Json
      }
      ops_update_company: {
        Args: {
          p_company: string
          p_name: string
          p_settings: Json
          p_slug: string
          p_ticket: string
        }
        Returns: undefined
      }
      ops_update_person: {
        Args: {
          p_company: string
          p_patch: Json
          p_ticket: string
          p_user: string
        }
        Returns: undefined
      }
      ops_update_task: {
        Args: {
          p_company: string
          p_patch: Json
          p_task: string
          p_ticket: string
        }
        Returns: undefined
      }
      ops_wipe_activity: {
        Args: { p_company: string; p_confirm_name: string; p_ticket: string }
        Returns: Json
      }
      overdue_alerts_due: { Args: { p_now?: string }; Returns: number }
      pass_task: {
        Args: {
          client_request_id?: string
          new_assignee_id: string
          note?: string
          task_id: string
        }
        Returns: Json
      }
      person_daily_reports: {
        Args: { p_from: string; p_to: string; p_user_id: string }
        Returns: Json
      }
      points_rule: {
        Args: { p_default: number; p_key: string; p_settings: Json }
        Returns: number
      }
      publish_due_scheduled: { Args: { p_now?: string }; Returns: number }
      purge_closed_tasks: { Args: never; Returns: Json }
      push_health: {
        Args: never
        Returns: {
          devices: number
          enabled_devices: number
          last_error: string
          last_error_at: string
          last_ok_at: string
          last_seen_at: string
          no_device_at: string
          user_id: string
        }[]
      }
      push_when: { Args: { p_at: string; p_now?: string }; Returns: string }
      react_to_task: {
        Args: { client_request_id?: string; p_code: string; p_task: string }
        Returns: Json
      }
      reaction_glyph: { Args: { p_code: string }; Returns: string }
      reaction_points: {
        Args: { p_code: string; p_settings: Json }
        Returns: number
      }
      reassign_task: {
        Args: {
          change_deadline?: boolean
          client_request_id?: string
          new_assignee_id: string
          new_deadline?: string
          note?: string
          task_id: string
        }
        Returns: Json
      }
      recurrence_falls_on: {
        Args: {
          d: string
          r: Database["public"]["Tables"]["recurrence_rules"]["Row"]
        }
        Returns: boolean
      }
      recurrence_in_phase: {
        Args: {
          d: string
          r: Database["public"]["Tables"]["recurrence_rules"]["Row"]
        }
        Returns: boolean
      }
      recurrence_next_on: {
        Args: {
          p_after: string
          r: Database["public"]["Tables"]["recurrence_rules"]["Row"]
        }
        Returns: string
      }
      recurrence_run_at: {
        Args: {
          p_on: string
          r: Database["public"]["Tables"]["recurrence_rules"]["Row"]
        }
        Returns: string
      }
      recurrence_spawn: { Args: { p_now?: string }; Returns: number }
      redeem_login_code: {
        Args: {
          p_code_hash: string
          p_device?: string
          p_ip_hash: string
          p_request_id?: string
          p_used_device?: string
        }
        Returns: Json
      }
      release_login_code: { Args: { p_code_id: string }; Returns: undefined }
      remind_daily_report: {
        Args: { client_request_id?: string; p_user_ids: string[] }
        Returns: Json
      }
      request_deadline: {
        Args: {
          client_request_id?: string
          proposed: string
          task_id: string
          words?: string
        }
        Returns: Json
      }
      resolve_points_dispute: {
        Args: {
          client_request_id?: string
          p_answer?: string
          p_dispute: string
          p_refund: boolean
        }
        Returns: Json
      }
      respond_event: {
        Args: { p_event: string; p_reason?: string; p_status: string }
        Returns: {
          created_at: string
          event_id: string
          reason: string | null
          responded_at: string | null
          status: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "event_participants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      revoke_sessions: {
        Args: {
          p_keep_current?: boolean
          p_keep_endpoint?: string
          p_user_id: string
        }
        Returns: Json
      }
      revoke_task: {
        Args: { client_request_id?: string; task_id: string }
        Returns: Json
      }
      ru_plural: {
        Args: { p_few: string; p_many: string; p_n: number; p_one: string }
        Returns: string
      }
      save_department: {
        Args: {
          client_request_id?: string
          p_head_id: string
          p_id: string
          p_name: string
          p_parent_id: string
        }
        Returns: Json
      }
      send_announcements_now: {
        Args: { announcement_ids: string[]; client_request_id?: string }
        Returns: Json
      }
      send_task_now: {
        Args: { client_request_id?: string; task_id: string }
        Returns: Json
      }
      set_notify_prefs: { Args: { p_prefs: Json }; Returns: Json }
      set_shop_order_status: {
        Args: {
          client_request_id?: string
          p_order_id: string
          p_status: Database["public"]["Enums"]["order_status"]
        }
        Returns: Json
      }
      settings_clock_ok: {
        Args: { p_midnight?: boolean; p_value: Json }
        Returns: boolean
      }
      settings_day_ok: { Args: { p_value: Json }; Returns: boolean }
      settings_int_ok: {
        Args: { p_hi: number; p_lo: number; p_value: Json }
        Returns: boolean
      }
      submit_daily_report: {
        Args: {
          client_request_id?: string
          p_arrived_at?: string
          p_day?: string
          p_left_at?: string
          p_summary?: string
        }
        Returns: Json
      }
      subordinates: { Args: { mgr: string }; Returns: string[] }
      task_crossed: {
        Args: { p_sub: string; p_task: string }
        Returns: boolean
      }
      task_echo: {
        Args: { p_task: Database["public"]["Tables"]["tasks"]["Row"] }
        Returns: boolean
      }
      task_follows_parent: {
        Args: {
          p_new: Database["public"]["Tables"]["tasks"]["Row"]
          p_old: Database["public"]["Tables"]["tasks"]["Row"]
        }
        Returns: boolean
      }
      task_handover: {
        Args: {
          p_assignee: string
          p_body: string
          p_deadline: string
          p_name: string
          p_note: string
          p_priority: Database["public"]["Enums"]["task_priority"]
          p_task: Database["public"]["Tables"]["tasks"]["Row"]
          p_title: string
        }
        Returns: string
      }
      task_of_my_company: { Args: { p_task: string }; Returns: boolean }
      task_owner: {
        Args: { p_task: Database["public"]["Tables"]["tasks"]["Row"] }
        Returns: string
      }
      task_sent_at: {
        Args: { p_fallback: string; p_task: string }
        Returns: string
      }
      task_signal_prefs: {
        Args: { p_role: string; p_user: string }
        Returns: Json
      }
      task_streak_of: {
        Args: { p_company: string; p_user: string }
        Returns: number
      }
      team_channel_alerts_due: { Args: { p_now?: string }; Returns: number }
      team_daily_report_day: { Args: { p_date?: string }; Returns: Json }
      team_daily_report_period: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      team_daily_reports_feed: {
        Args: {
          p_before?: string
          p_days?: number
          p_query?: string
          p_unchecked?: boolean
          p_user?: string
        }
        Returns: Json
      }
      team_role: {
        Args: { r: Database["public"]["Enums"]["user_role"] }
        Returns: boolean
      }
      thank_errand: {
        Args: { client_request_id?: string; p_id: string }
        Returns: Json
      }
      transition_errand: {
        Args: {
          client_request_id?: string
          p_id: string
          p_reason?: string
          p_to: string
        }
        Returns: Json
      }
      transition_task: {
        Args: {
          client_request_id?: string
          payload?: Json
          task_id: string
          to_status: Database["public"]["Enums"]["task_status"]
        }
        Returns: Json
      }
      tv_board: { Args: { p_guest?: boolean }; Returns: Json }
      tv_board_cap: { Args: never; Returns: string }
      tv_board_control: {
        Args: {
          p_board_until?: string
          p_clear_point?: boolean
          p_point?: string
          p_view?: string
        }
        Returns: {
          applied_version: number | null
          awake_until: string | null
          board_guest: boolean
          board_id: string | null
          board_point: string | null
          board_until: string | null
          board_view: string
          calendar_view: string
          carousel: boolean
          clock_style: string
          company_id: string
          employee_id: string | null
          expires_at: string | null
          guest: boolean
          guest_until: string | null
          health: Json | null
          mode: string
          rating_view: string
          reload_requested_at: string | null
          scale: number
          scene: string
          scene_set_at: string | null
          seen_at: string | null
          task_id: string | null
          updated_at: string
          updated_by: string | null
          version: number
          week_board_id: string | null
          week_board_until: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tv_state"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      tv_calendar: {
        Args: { p_days?: number; p_from?: string; p_guest?: boolean }
        Returns: Json
      }
      tv_control: {
        Args: {
          p_board?: string
          p_board_guest?: boolean
          p_board_minutes?: number
          p_calendar?: string
          p_carousel?: boolean
          p_clock?: string
          p_employee_id?: string
          p_guest?: boolean
          p_mode?: string
          p_rating?: string
          p_reload?: boolean
          p_scale?: number
          p_scene?: string
          p_task_id?: string
          p_wake?: boolean
        }
        Returns: {
          applied_version: number | null
          awake_until: string | null
          board_guest: boolean
          board_id: string | null
          board_point: string | null
          board_until: string | null
          board_view: string
          calendar_view: string
          carousel: boolean
          clock_style: string
          company_id: string
          employee_id: string | null
          expires_at: string | null
          guest: boolean
          guest_until: string | null
          health: Json | null
          mode: string
          rating_view: string
          reload_requested_at: string | null
          scale: number
          scene: string
          scene_set_at: string | null
          seen_at: string | null
          task_id: string | null
          updated_at: string
          updated_by: string | null
          version: number
          week_board_id: string | null
          week_board_until: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tv_state"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      tv_emit: {
        Args: {
          p_actor: string
          p_amount: number
          p_company: string
          p_kind: string
          p_task: string
          p_title: string
          p_title_guest?: string
        }
        Returns: undefined
      }
      tv_events_prune: { Args: { p_days?: number }; Returns: number }
      tv_focus: { Args: never; Returns: Json }
      tv_guest_on: {
        Args: { p_state: Database["public"]["Tables"]["tv_state"]["Row"] }
        Returns: boolean
      }
      tv_heartbeat: {
        Args: { p_applied_version?: number; p_health?: Json }
        Returns: undefined
      }
      tv_overlay: { Args: never; Returns: Json }
      tv_pair_confirm: {
        Args: {
          p_code_hash: string
          p_request_id: string
          p_screen_id?: string
        }
        Returns: Json
      }
      tv_pair_issue: {
        Args: {
          p_code_hash: string
          p_device?: string
          p_ip_hash: string
          p_prev_secret_hash?: string
          p_secret_hash: string
          p_ttl_seconds?: number
        }
        Returns: Json
      }
      tv_pair_poll: { Args: { p_secret_hash: string }; Returns: Json }
      tv_pair_release: { Args: { p_id: string }; Returns: undefined }
      tv_rating: {
        Args: { p_guest?: boolean; p_period?: string }
        Returns: Json
      }
      tv_stage: {
        Args: { p_status: Database["public"]["Enums"]["task_status"] }
        Returns: string
      }
      tv_summary: { Args: { p_guest?: boolean }; Returns: Json }
      tv_task_story: { Args: { p_task: string }; Returns: Json }
      tv_touch: {
        Args: { p_company: string; p_guest_minutes?: number }
        Returns: number
      }
      tv_week_board: {
        Args: { p_board?: string }
        Returns: {
          applied_version: number | null
          awake_until: string | null
          board_guest: boolean
          board_id: string | null
          board_point: string | null
          board_until: string | null
          board_view: string
          calendar_view: string
          carousel: boolean
          clock_style: string
          company_id: string
          employee_id: string | null
          expires_at: string | null
          guest: boolean
          guest_until: string | null
          health: Json | null
          mode: string
          rating_view: string
          reload_requested_at: string | null
          scale: number
          scene: string
          scene_set_at: string | null
          seen_at: string | null
          task_id: string | null
          updated_at: string
          updated_by: string | null
          version: number
          week_board_id: string | null
          week_board_until: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tv_state"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      tv_week_end: { Args: never; Returns: string }
      unseen_task_alerts_due: { Args: { p_now?: string }; Returns: number }
      update_company_profile: { Args: { p_name: string }; Returns: Json }
      update_company_settings: { Args: { patch: Json }; Returns: Json }
      visits_due_expiry: { Args: { p_now?: string }; Returns: number }
      voice_keep: {
        Args: { p_keep: boolean; p_path: string }
        Returns: boolean
      }
      voice_mark_purged: { Args: { p_paths: string[] }; Returns: number }
      voice_purge_due: {
        Args: { p_limit?: number; p_now?: string }
        Returns: {
          company_id: string
          path: string
        }[]
      }
      voice_retention_days: {
        Args: { p_default: number; p_key: string; p_settings: Json }
        Returns: number
      }
    }
    Enums: {
      absence_kind: "vacation" | "sick" | "other"
      ai_log_kind: "stt" | "parse" | "query"
      ai_source: "voice" | "typed" | "shared"
      availability_t: "active" | "vacation" | "sick"
      delivery_channel: "push" | "telegram" | "sms"
      delivery_status: "queued" | "sent" | "failed"
      errand_status: "sent" | "accepted" | "done" | "declined" | "cancelled"
      inbox_status:
        | "recorded"
        | "transcribed"
        | "parsed"
        | "confirmed"
        | "discarded"
      message_type: "text" | "voice" | "photo" | "status_change" | "system"
      order_status: "pending" | "approved" | "delivered" | "cancelled"
      point_source:
        | "manual"
        | "auto_rule"
        | "reaction"
        | "shop_hold"
        | "shop_release"
      task_priority: "low" | "normal" | "high"
      task_status:
        | "scheduled"
        | "sent"
        | "accepted"
        | "in_progress"
        | "pending_review"
        | "done"
        | "rework"
        | "declined"
        | "revoked"
      user_role:
        | "director"
        | "manager"
        | "employee"
        | "shopkeeper"
        | "tv"
        | "secretary"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      absence_kind: ["vacation", "sick", "other"],
      ai_log_kind: ["stt", "parse", "query"],
      ai_source: ["voice", "typed", "shared"],
      availability_t: ["active", "vacation", "sick"],
      delivery_channel: ["push", "telegram", "sms"],
      delivery_status: ["queued", "sent", "failed"],
      errand_status: ["sent", "accepted", "done", "declined", "cancelled"],
      inbox_status: [
        "recorded",
        "transcribed",
        "parsed",
        "confirmed",
        "discarded",
      ],
      message_type: ["text", "voice", "photo", "status_change", "system"],
      order_status: ["pending", "approved", "delivered", "cancelled"],
      point_source: [
        "manual",
        "auto_rule",
        "reaction",
        "shop_hold",
        "shop_release",
      ],
      task_priority: ["low", "normal", "high"],
      task_status: [
        "scheduled",
        "sent",
        "accepted",
        "in_progress",
        "pending_review",
        "done",
        "rework",
        "declined",
        "revoked",
      ],
      user_role: [
        "director",
        "manager",
        "employee",
        "shopkeeper",
        "tv",
        "secretary",
      ],
    },
  },
} as const
