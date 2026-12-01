# UNIVERSAL WORKSPACE & GIT WORKTREE MANAGER (PHASE 0)

## 1. Objective & Architecture
The Universal Worktree Manager (`server/orchestration/workspace/worktree-manager.mjs`) guarantees strict workspace isolation for concurrent agent tasks. Each subtask runs within its own dedicated Git worktree on an independent branch, completely isolated from the primary repository tree.

## 2. Worktree Lifecycle
```
[Task Dispatched] ──► [Create Worktree & Branch] ──► [Acquire Lock]
                                                            │
[Safe Cleanup] ◄── [Check Dirty & Conflicts] ◄── [Execute Task]
```

## 3. Core API Contract
1. `createWorkspace({ taskId, branchName, baseBranch })`:
   - Creates worktree directory at `.orchestration-worktrees/wt-<taskId>`.
   - Creates a dedicated Git branch `orchestration/task-<taskId>` from `baseBranch`.
   - Writes `.workspace-lock.json` to prevent concurrent modification.
2. `lockWorkspace(worktreePath, lockInfo)` / `unlockWorkspace(worktreePath)`:
   - Concurrency barrier ensuring no two agents access the same worktree simultaneously.
3. `getGitStatus(worktreePath)`:
   - Evaluates dirty state and lists modified/untracked files.
4. `getDiff(worktreePath)`:
   - Retrieves staged and unstaged diffs for review and evidence collection.
5. `detectConflicts(worktreePath, targetBranch)`:
   - Uses `git merge-tree` to detect merge conflicts before attempting integration.
6. `cleanupWorkspace(taskId, { force, deleteBranch })`:
   - Validates that no active task is running.
   - Refuses cleanup if uncommitted changes exist (unless `force: true`).
   - Removes worktree via `git worktree remove` and deletes temporary branch.

## 4. Empirical Verification
- **Verified in Test D (`tests/orchestration/worktree.test.mjs`):**
  - Three concurrent workspaces (`wt-task_alpha`, `wt-task_beta`, `wt-task_gamma`) created simultaneously.
  - Files created in one workspace were confirmed absent in the other two.
  - Safe cleanup mechanism successfully rejected deletion of dirty workspaces without force flag.
  - Complete clean up and branch pruning completed with zero orphan references.

