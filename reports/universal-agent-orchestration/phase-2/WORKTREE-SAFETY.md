# Phase 2 — Git Worktree Safety & Dirty Repository Protection Report

## 1. Problem Statement: The Dirty Repository Challenge

In production desktop development environments, developers often have uncommitted files in their main working directory (modified tracked files, staged changes, untracked drafts, and active editor buffers).
Previous systems treated a dirty repository either by throwing an unhandled `dirtyRepository` error or, worse, running risky operations like `git stash` or `git commit -a`, which risk corrupting user changes.

## 2. Invariants & Implementation

`UniversalWorktreeManager` enforces the following safety invariants:

1. **Zero Interference with Main Working Tree:**
   * NEVER runs `git stash` or `git stash pop`.
   * NEVER runs `git commit`, `git reset`, or `git checkout` on the main repository.
   * NEVER modifies or overwrites any user files in the main working tree.

2. **Explicit Base Commit Resolution:**
   * When creating a task workspace, `UniversalWorktreeManager` resolves the explicit base commit SHA:
     ```javascript
     const baseCommitRes = await execGit(['rev-parse', baseBranch], this.repoRoot);
     const baseCommit = baseCommitRes.ok ? baseCommitRes.stdout.trim() : 'HEAD';
     ```
   * The new worktree is created from `baseCommit` via `git worktree add -b <branch> <path> <baseCommit>`.
   * Because it is checked out at a committed commit, the new worktree is 100% clean and isolated, without inheriting the main working tree's uncommitted files.

3. **Agent Non-Inheritance Warning:**
   * If `checkMainRepoStatus()` detects uncommitted files in the main repository, it generates a clear warning:
     `"Main working directory has N uncommitted changes. These changes are strictly preserved and NOT inherited in this workspace."`

4. **Workspace Concurrency Locking:**
   * Every worktree directory receives `.workspace-lock.json` containing:
     `{ worktreePath, taskId, agentId, branch, baseCommit, pid, lockedAt, active: true }`.
   * Any concurrent task attempting to claim or lock that directory is immediately rejected.

5. **Cleanup Guards & Ownership Validation:**
   * `cleanupWorkspace()` validates that the calling task owns the lock.
   * Refuses to clean up if the workspace is actively locked by a running task unless `force: true` is passed.
   * Refuses to clean up if the workspace contains unsaved agent changes unless `force: true` is passed.
   * Only deletes git branches that match `orchestration/task-*`.

6. **Gitignore Protection:**
   * Added `/.orchestration-worktrees/` to `.gitignore` to prevent agent workspaces from polluting the main repository's status.

## 3. Empirical Verification (Test 6, 7, 8)

* **Test 6:** Ran with 2 staged files, 9 modified files, and 40 untracked files in the main working directory. Created a worktree, executed tasks inside it, and cleaned it up. Verified that the main repository's 51 uncommitted files remained 100% untouched before and after the test.
* **Test 7:** Created two concurrent worktrees (`wt-iso_task_1` and `wt-iso_task_2`). Verified that files created in one worktree do NOT appear in the other worktree or the main repository.
* **Test 8:** Attempted concurrent lock acquisition on an active workspace; verified immediate rejection with `Workspace is already locked`. Verified cleanup rejection while active task is running.
