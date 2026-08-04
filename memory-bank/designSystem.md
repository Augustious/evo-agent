# Evo-Agent Design System

> Source of truth for Observatory UI. Implementation lives in `apps/observatory/src/styles.css`.  
> Owner role: Design Director (`.cursor/rules/roles_designer.mdc`).

## Product surfaces

| Surface | Route | Job to be done |
|--------|--------|----------------|
| Workspace | `/workspace` | Ask with cognitive assets; see citations / graph / sufficiency |
| Lab | `/lab` | Cultivate agents: roster → open one → prove growth → learn → bind compute |
| Lab detail | `/lab/agents/:id` | One agent’s growth story + actions |

Never blur Workspace (use) and Lab (grow).

## Design principles

1. **One job per viewport** — primary object + primary action; everything else progressive.
2. **Assets over chrome** — Agent identity, proof delta, curriculum beat marketing copy.
3. **Decision density** — every visible number needs a label and a next-step implication.
4. **Quiet craft** — atmosphere via subtle texture/gradient tokens, not purple glow kits.
5. **Honest empty states** — empty queue / no agents / no proof is instructional, not blank.

## Tokens (CSS variables)

Defined on `:root` in `styles.css`. Prefer semantic names over raw hex in components.

| Token group | Examples | Usage |
|-------------|----------|--------|
| Surface | `--bg`, `--panel`, `--panel-soft`, `--line` | Page / panel / borders |
| Text | `--ink`, `--muted` | Primary / secondary copy |
| Accent | `--accent`, `--accent-soft` | Primary CTA, focus, selected |
| Status | `--ok`, `--warn`, `--danger` (or data-status) | idle / learning / error |
| Radius | `--radius`, `--radius-sm` | Controls & panels |
| Shadow | `--shadow` | Elevation sparingly (interactive only) |
| Type | system stack via CSS; display sparingly | App UI ≠ landing poster |

Do not invent one-off hex in JSX/CSS modules unless promoting a new token here first.

## Type & spacing

- Base: 14–16px body; titles 18–28px depending on surface.
- Line-height: ~1.45 body, ~1.2 titles.
- Spacing scale: **4 / 8 / 12 / 16 / 24 / 32 / 48**.
- Section gap on Lab: 24–32px; within a control group: 8–12px.

## Lab information architecture (canonical)

### `/lab` home

**规则：Primary ≠ Widest。**  
名册是选择对象（紧凑轨 ~260–320px），不是填满剩余宽度的大海报。  
宽面留给「做事」：编排审核长文、创建向导。借鉴 Linear / 邮件：左选右做。

```
┌──────────────┬──────────────────────────────────────┐
│ 名册 320px   │ 工作面（编排 / 创建）                   │
│ 紧凑行扫描   │ Tabs: 协作 | 自治 | 审核               │
│ 新建/导入    │ 审核：2 行截断 + 展开                  │
│ → 进详情     │ 创建打开时替换本栏，不挤进窄轨           │
└──────────────┴──────────────────────────────────────┘
```

Mobile: roster first (full width), work surface below.

### `/lab/agents/:id`

```
Toolbar (back + agent name + status)
Overview strip (charter thesis + curriculum progress + compute chip)
Tabs or stacked sections with clear H2:
  1. 证明 (Task proof / growth map)
  2. 知识 (graph summary)
  3. 行动 (growth loop / ask entry)
  4. 设置 (LLM, bundle, charter edit)
```

Avoid infinite equal-weight panels.

## Components patterns

| Pattern | When |
|---------|------|
| Roster row | Agent list item; whole row navigates |
| Ops tab | Mutually exclusive Lab ops |
| Soft panel | Group related controls; not every paragraph in a card |
| Status pill | Agent lifecycle only |
| Toast / inline message | Transient ops feedback under the acting panel |
| Primary button | One per visible task group |

## Anti-patterns (documented failures)

These were wrong in early Lab and must not return:

1. **Module dump** — AgentList + create wall + collab + autonomy + review all same weight.
2. **Result spam** — huge `<pre>` collaboration synthesis in the first viewport.
3. **English kicker theater** — “Collaboration / Autonomy” as decoration without hierarchy.
4. **Metric vanity** — memory/entity counts presented as “proof”.
5. **Detail avalanche** — map + graph + proof + all settings in one scroll with no grouping.
6. **Refresh as identity** — chrome buttons competing with Create/Import.
7. **Weight inversion** — secondary ops rail visually heavier than primary roster.
8. **Unbounded review text** — long statements must clamp (2 lines) + expand; never blow the rail.
9. **Decorative page gutters** — Lab uses near-full shell width; do not center a narrow 880–1180 column on ultrawide.
10. **Primary = widest fallacy** — giving the roster `1fr` because it is “main” wastes space; pickers stay compact.

## Critique protocol (before shipping UI)

1. State the single job.
2. List 3 current errors (IA / hierarchy / copy / state).
3. Propose structure (wire verbally).
4. Implement with tokens only.
5. Walk mobile + desktop; fix layout shift.
6. Sync this file if patterns changed.
