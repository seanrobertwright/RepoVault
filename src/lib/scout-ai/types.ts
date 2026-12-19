export interface UserContext {
  repos: Array<{
    fullName: string;
    language: string | null;
    tags: string[];
    source: string;
  }>;
  feedback?: Array<{ repoFullName: string; feedback: 'up' | 'down' }>;
  recentlyViewed?: string[];   // fullNames of recently viewed/starred/compared repos
}
