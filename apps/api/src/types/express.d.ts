export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string | null;
  emailVerifiedAt: Date | null;
  createdAt: Date;
}

export interface AuthContext {
  user: AuthenticatedUser;
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export {};
