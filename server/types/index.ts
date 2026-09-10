export interface AuthenticatedRequest {
  user: {
    id: string;
    role: string;
    institute_id?: string;
  };
}
