export interface User {
  id: number;
  username: string;
  role: string;
  company: string | null;
  name?: string;
  email?: string;
  phone?: string;
  tech_id?: number | null;
  needs_email?: boolean;
  email_bounced?: boolean;
  email_bounce_reason?: string | null;
  profile_complete?: boolean;
  missing_fields?: string[];
  registration_claro?: string | null;
  toa_login?: string | null;
  permissions?: string[];
  is_master?: boolean;
  is_coordenador?: boolean;
  totp_enabled?: boolean;
  totp_verified?: boolean;
  totp_expires_at?: number;
  requires_totp_setup?: boolean;
  requires_totp_verify?: boolean;
  must_change_password?: boolean;
  theme_preference?: 'dark' | 'light' | 'claro';
}

export interface ProfileUpdatePayload {
  name?: string;
  email?: string;
  phone?: string;
  current_password?: string;
  new_password?: string;
  theme_preference?: 'dark' | 'light' | 'claro';
}

export interface Favorite {
  id: number;
  title: string;
  link: string;
  color: string;
  access_count: number;
  created_at: string;
}

export interface Technician {
  id: number;
  name: string;
  cpf: string | null;
  phone: string | null;
  identity: string | null;
  dob: string | null;
  role: string;
  area: string | null;
  team_type: string | null;
  shirt_size: string | null;
  boot_size: string | null;
  pants_size: string | null;
  jacket_size: string | null;
  team: string | null;
  company: string | null;
  registration_claro: string | null;
  registration_third: string | null;
  toa_login: string | null;
  phone_model: string | null;
  imei_1: string | null;
  imei_2: string | null;
  email: string | null;
  nr6_expiration?: string | null;
  nr10_expiration?: string | null;
  nr35_expiration?: string | null;
  aso_expiration?: string | null;
  nr6_file?: string | null;
  nr10_file?: string | null;
  nr35_file?: string | null;
  aso_file?: string | null;
  created_at: string | null;
}

export interface TirePositionInfo {
  brand?: string;
  install_km?: number;
  last_rotation_km?: number;
  next_check_km?: number;
  tread_mm?: string;
  condition?: 'ok' | 'warning' | 'critical';
  notes?: string;
  updated_at?: string;
}

export interface Vehicle {
  id: number;
  plate: string;
  type: string;
  model: string | null;
  responsible_tech_id: number | null;
  responsible_name: string | null;
  has_rack: boolean;
  has_basket: boolean;
  has_giroflex: boolean;
  has_inverter: boolean;
  ticket_car: string | null;
  area_rede: string | null;
  base: string | null;
  setor: string | null;
  condutor_dia: string | null;
  condutor_tarde: string | null;
  condutor_madrugada: string | null;
  subclus: string | null;
  current_km?: number | null;
  crlv_number?: string | null;
  crlv_expiration?: string | null;
  insurance_company?: string | null;
  insurance_expiration?: string | null;
  rental_company?: string | null;
  contract_number?: string | null;
  operational_status?: string | null;
  tires_json?: Record<string, TirePositionInfo> | null;
  open_damages_count?: number;
  pending_inspections_count?: number;
  oldest_pending_minutes?: number;
  pending_has_damage?: boolean;
  last_approved_by_name?: string | null;
  last_approved_at?: string | null;
}

export interface InventoryItem {
  id: number;
  category: string;
  name: string;
  quantity: number;
  serial_number: string | null;
  description: string | null;
  created_at: string;
}

export interface ManagedUser {
  id: number;
  username: string;
  role: string;
  tech_id: number | null;
  tech_name: string | null;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  area?: string | null;
  created_at: string;
  last_login_at?: string | null;
  last_login_at_fmt?: string | null;
  last_login_device?: string | null;
  last_login_ip?: string | null;
  last_login_location?: string | null;
  permissions?: string[];
  is_master?: boolean;
  is_coordenador?: boolean;
  totp_enabled?: boolean;
  totp_verified?: boolean;
  totp_expires_at?: number;
  requires_totp_setup?: boolean;
  requires_totp_verify?: boolean;
}

export interface Evaluation {
  id: number;
  technician_id: number;
  technician_name: string;
  company: string;
  role: string;
  area: string;
  behavior_score: number;
  productivity_score: number;
  technical_kpi_score: number;
  process_score: number;
  overall_score: number;
  comments: string;
  evaluator_username: string;
  created_at: string;
}

export interface TaskAttachment {
  id: number;
  filename: string;
  filepath: string;
  filesize: number;
  created_at?: string;
}

export interface UserTask {
  id: number;
  title: string;
  priority: string;
  due_date: string | null;
  assigned_tech_id: number | null;
  assigned_tech_name: string;
  description: string;
  status: string;
  region?: string;
  ticket?: string;
  event_type?: string;
  measurement?: string;
  attachments?: TaskAttachment[];
  created_at: string;
}

export interface UserNote {
  id: number;
  title: string;
  responsible_name: string;
  content: string;
  due_date?: string | null;
  status?: string;
  created_at: string;
  updated_at: string;
}

export interface TeamFinanceRecord {
  id: number;
  tech1_id: number;
  tech2_id: number;
  tech1_name: string;
  tech2_name: string;
  area: string;
  amount: number;
  reference_month: string;
  created_at: string;
}

export interface ConsumableFinanceRecord {
  id: number;
  description: string;
  area: string;
  amount: number;
  reference_month: string;
  created_at: string;
}

export interface ProjectFolder {
  id: number;
  name: string;
  parent_id: number | null;
  created_at: string;
  file_count: number;
  folder_count: number;
}

export interface ProjectFolderFile {
  id: number;
  folder_id: number | null;
  filename: string;
  content_type: string;
  file_size: number;
  uploaded_by: string;
  created_at: string;
  url: string;
}

export interface Project {
  id: number;
  name: string;
  description: string | null;
  area: string | null;
  folder_id: number | null;
  kmz_path: string | null;
  pdf_path: string | null;
  created_at: string;
}

export interface RouteKmzPoint {
  lat: number;
  lng: number;
  name?: string;
}

export type RouteKmzPath = [number, number][] | { coords: [number, number][]; color?: string };

export interface RouteKmzFile {
  id: string;
  kmz_filename: string;
  kmz_distance_km: number;
  kmz_paths: RouteKmzPath[];
  kmz_points: RouteKmzPoint[];
  uploaded_at?: string;
}

export interface RouteItem {
  id: number;
  name: string;
  type: string;
  description: string | null;
  created_at: string;
  created_at_fmt: string;
  lines_count: number;
  folders_count?: number;
  visit_count?: number;
  has_kmz?: boolean;
  kmz_count?: number;
  kmz_files?: RouteKmzFile[];
  kmz_filename?: string;
  kmz_distance_km?: number;
  kmz_paths?: RouteKmzPath[];
  kmz_points?: RouteKmzPoint[];
}

export interface RouteLine {
  id: number;
  route_id: number;
  stretch_name: string;
  pop_box: string | null;
  cable_type: string | null;
  notes: string | null;
  address: string | null;
  event_type?: string | null;
  measurement?: string | null;
  created_at: string;
}

export interface RouteFolder {
  id: number;
  route_id: number;
  parent_id: number | null;
  name: string;
  created_at: string;
  creator_name: string | null;
}

export interface RouteFile {
  id: number;
  route_id: number;
  folder_id: number | null;
  filename: string;
  filepath: string;
  filesize: number;
  filetype: string;
  uploaded_at: string;
  uploader_name: string | null;
}

export interface MapaEvento {
  id: number;
  lat: number;
  lng: number;
  type: string;
  area?: string;
  date?: string;
  description?: string;
}

export interface Auditoria {
  id: number;
  os: string;
  created_date: string;
  created_by: string;
  created_by_id?: number | null;
  responsible: string;
  responsible_id?: number | null;
  status: 'Acionado' | 'Aprovado' | 'Reprovado' | 'Reclassificado';
  audit_date: string | null;
  observations: string | null;
  photos: string[];
  is_duplicate?: boolean;
  created_at: string;
}

export interface Aceitacao {
  id: number;
  os: string;
  created_date: string;
  created_by: string;
  created_by_id?: number | null;
  responsible: string;
  responsible_id?: number | null;
  status: 'Acionado' | 'Aprovado' | 'Reprovado' | 'Reclassificado';
  acceptance_date: string | null;
  observations: string | null;
  photos: string[];
  is_duplicate?: boolean;
  created_at: string;
}

export interface EstratificacaoData {
  total_records: number;
  reincidencia_count: number;
  reincidencia_rate: string;
  top_ofensor: string;
  top_causa: string;
  reincidencias_routes: Array<{
    name: string;
    count: number;
    tickets: string[];
    subcluster: string;
    last_address: string;
    last_date: string;
  }>;
  reincidencias_addresses: Array<{
    address: string;
    full_address: string;
    count: number;
    route: string;
    tickets: string[];
    last_date: string;
  }>;
  maiores_ofensores: Array<{
    name: string;
    count: number;
    pct: string;
  }>;
  principais_causas: Array<{
    name: string;
    count: number;
    pct: string;
  }>;
  by_topic: Record<string, number>;
  last_updated: string;
}
