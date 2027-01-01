export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
  permissions: string[];
  mustChangePassword?: boolean;
}
export interface AuthResponse {
  accessToken: string;
  user: SessionUser;
}
export const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Administrador',
  ALMACEN: 'Almacén',
  TECNICO: 'Técnico',
  CONSULTA: 'Consulta',
};