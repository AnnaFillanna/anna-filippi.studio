export type AnalyticsRole = 'owner' | 'admin' | 'viewer';
export type AnalyticsProvider =
  | 'google_search_console'
  | 'google_analytics'
  | 'bing_webmaster'
  | 'pagespeed_insights'
  | 'open_seo'
  | 'manual';
export type AnalyticsIntegrationStatus = 'pending' | 'connected' | 'paused' | 'error' | 'revoked';
export type AnalyticsDataStatus = 'available' | 'partial' | 'no_data' | 'stale' | 'unavailable';
export type AnalyticsMetricUnit = 'count' | 'ratio' | 'position' | 'milliseconds' | 'score';
export type AnalyticsSearchSource = 'google_search_console' | 'bing_webmaster';

export type Database = {
  public: {
    Tables: {
      analytics_projects: {
        Row: {
          id: string;
          slug: string;
          name: string;
          primary_domain: string;
          timezone: string;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          primary_domain: string;
          timezone?: string;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          name?: string;
          primary_domain?: string;
          timezone?: string;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      analytics_project_members: {
        Row: {
          project_id: string;
          user_id: string;
          role: AnalyticsRole;
          created_at: string;
        };
        Insert: {
          project_id: string;
          user_id: string;
          role: AnalyticsRole;
          created_at?: string;
        };
        Update: {
          project_id?: string;
          user_id?: string;
          role?: AnalyticsRole;
          created_at?: string;
        };
        Relationships: [];
      };
      analytics_integrations: {
        Row: {
          id: string;
          project_id: string;
          provider: AnalyticsProvider;
          external_property_id: string;
          status: AnalyticsIntegrationStatus;
          granted_scopes: string[];
          last_attempt_at: string | null;
          last_success_at: string | null;
          last_error_code: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          provider: AnalyticsProvider;
          external_property_id: string;
          status?: AnalyticsIntegrationStatus;
          granted_scopes?: string[];
          last_attempt_at?: string | null;
          last_success_at?: string | null;
          last_error_code?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          provider?: AnalyticsProvider;
          external_property_id?: string;
          status?: AnalyticsIntegrationStatus;
          granted_scopes?: string[];
          last_attempt_at?: string | null;
          last_success_at?: string | null;
          last_error_code?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      analytics_daily_metrics: {
        Row: {
          id: string;
          project_id: string;
          integration_id: string | null;
          source: AnalyticsProvider;
          metric_key: string;
          metric_date: string;
          value: number | null;
          unit: AnalyticsMetricUnit;
          dimensions: Record<string, unknown>;
          dimensions_key: string;
          data_status: AnalyticsDataStatus;
          source_updated_at: string | null;
          synced_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          integration_id?: string | null;
          source: AnalyticsProvider;
          metric_key: string;
          metric_date: string;
          value?: number | null;
          unit: AnalyticsMetricUnit;
          dimensions?: Record<string, unknown>;
          data_status?: AnalyticsDataStatus;
          source_updated_at?: string | null;
          synced_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          integration_id?: string | null;
          source?: AnalyticsProvider;
          metric_key?: string;
          metric_date?: string;
          value?: number | null;
          unit?: AnalyticsMetricUnit;
          dimensions?: Record<string, unknown>;
          data_status?: AnalyticsDataStatus;
          source_updated_at?: string | null;
          synced_at?: string;
        };
        Relationships: [];
      };
      analytics_search_queries: {
        Row: {
          id: string;
          project_id: string;
          integration_id: string | null;
          source: AnalyticsSearchSource;
          metric_date: string;
          query: string | null;
          page_url: string | null;
          country: string | null;
          device: string | null;
          clicks: number | null;
          impressions: number | null;
          ctr: number | null;
          avg_position: number | null;
          data_status: AnalyticsDataStatus;
          source_updated_at: string | null;
          synced_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          integration_id?: string | null;
          source: AnalyticsSearchSource;
          metric_date: string;
          query?: string | null;
          page_url?: string | null;
          country?: string | null;
          device?: string | null;
          clicks?: number | null;
          impressions?: number | null;
          ctr?: number | null;
          avg_position?: number | null;
          data_status?: AnalyticsDataStatus;
          source_updated_at?: string | null;
          synced_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          integration_id?: string | null;
          source?: AnalyticsSearchSource;
          metric_date?: string;
          query?: string | null;
          page_url?: string | null;
          country?: string | null;
          device?: string | null;
          clicks?: number | null;
          impressions?: number | null;
          ctr?: number | null;
          avg_position?: number | null;
          data_status?: AnalyticsDataStatus;
          source_updated_at?: string | null;
          synced_at?: string;
        };
        Relationships: [];
      };
      analytics_sync_logs: {
        Row: {
          id: string;
          project_id: string;
          integration_id: string;
          source: AnalyticsProvider;
          period_start: string | null;
          period_end: string | null;
          status: 'running' | 'succeeded' | 'partial' | 'failed' | 'cancelled';
          rows_received: number;
          rows_upserted: number;
          started_at: string;
          finished_at: string | null;
          error_code: string | null;
        };
        Insert: {
          id?: string;
          project_id: string;
          integration_id: string;
          source: AnalyticsProvider;
          period_start?: string | null;
          period_end?: string | null;
          status: 'running' | 'succeeded' | 'partial' | 'failed' | 'cancelled';
          rows_received?: number;
          rows_upserted?: number;
          started_at?: string;
          finished_at?: string | null;
          error_code?: string | null;
        };
        Update: {
          id?: string;
          project_id?: string;
          integration_id?: string;
          source?: AnalyticsProvider;
          period_start?: string | null;
          period_end?: string | null;
          status?: 'running' | 'succeeded' | 'partial' | 'failed' | 'cancelled';
          rows_received?: number;
          rows_upserted?: number;
          started_at?: string;
          finished_at?: string | null;
          error_code?: string | null;
        };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      analytics_totp_enrollment_allowed: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      analytics_session_is_valid: {
        Args: Record<string, never>;
        Returns: boolean;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
