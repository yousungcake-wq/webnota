import { GitHubClient } from './github'

/**
 * Versions of one document in its repository (M9-15, SH-05): the commits that changed its
 * file, and its bytes at one of them. History cleanup (SY-03) removes older ones.
 */
export interface Version {
  sha: string
  login: string | null
  name: string | null
  at: number
  message: string
}

const split = (repo: string) => repo.split('/', 2) as [string, string]

export async function listVersions(token: string, repo: string, path: string, branch: string): Promise<Version[]> {
  const commits = await new GitHubClient(token).listCommits(...split(repo), { path, perPage: 50, sha: branch })
  return commits.map((c) => ({
    sha: c.sha,
    login: c.author?.login ?? null,
    name: c.commit.author?.name ?? null,
    at: Date.parse(c.commit.author?.date ?? '') || 0,
    message: c.commit.message,
  }))
}

export function versionBytes(token: string, repo: string, path: string, sha: string) {
  return new GitHubClient(token).getRaw(...split(repo), path, sha)
}
