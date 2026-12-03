# Decision Record Contract

Use one `plans/<topic>-decisions-zh.md` per discussion. Keep this record as the
source of truth for decisions; a feature plan links here and owns delivery
progress and approvals. Do not duplicate the whole interview in both files.

These ignored records support continuation in this workspace. They are not
shared across clones or machines by Git. When approved conclusions need durable
team documentation, hand them to `$feature-workflow` to assess the appropriate
paired documents; do not silently publish the interview or create tracked ADRs.
Never record credentials, API keys, payment details, or unnecessary personal data.

## Required Information

Keep the record compact, in Traditional Chinese prose with literal technical
identifiers. The headings below are a usable starting point, not a requirement
to fill irrelevant fields with speculation.

```markdown
# <主題> 決策紀錄

狀態：exploring / awaiting confirmation / confirmed / paused
更新日期：<date>
範圍與非目標：<current discussion scope>
環境基準：<branch / HEAD / relevant verified environment facts>
相關實作計畫：<path, or none yet>

## 需求與已確認答案

- <answer, source/user round, and confirmation status>

## 決策與依賴

| ID  | 問題 | 依賴 | 狀態 | 目前結論與理由 | 來源 |
| --- | ---- | ---- | ---- | -------------- | ---- |
| D1  | ...  | none | open | ...            | ...  |

## 候選方案與取捨

- <viable options, conditional recommendation, costs and migration tradeoffs>

## 查證事實與待驗證事項

- <fact or unknown; primary-source URL or repo path; checked date/version>
- <inference or temporary assumption; what validates it and what it blocks>

## 下一輪與恢復位置

- <ready questions, blocked dependencies, pending research>

## 確認與變更記錄

- <round/date, user decision or correction, superseded IDs, affected branches>
- <shared-understanding confirmation, or still awaiting response>
```

Use decision states `open`, `proposed`, `confirmed`, `deferred`, and `superseded`.
Label recommendations, assumptions, and unknowns explicitly; only an actual user
answer confirms a preference or product choice. Facts require evidence, not a
user vote. A `deferred` item states why, its effect on the recommendation, and
the work it blocks. Preserve replaced conclusions and link their replacements
when useful; do not turn the record into a full transcript.

## Save and Recover

After each round, write the answers, updated decisions and dependencies, relevant
sources, and next frontier. Briefly confirm the saved path. If writing fails,
say that recovery is not yet durable and retain a concise handoff in the reply;
do not claim that the record was saved.

On resumption, read the actual file and check for changed constraints, repository
state, or stale research affecting the next decision. Report conflicts and reopen
only the affected decisions. When several sessions could match, ask which one
to resume instead of merging them silently. Missing records are missing evidence;
never invent their answers. Preserve current explicit user corrections over an
older record and save them before continuing.
