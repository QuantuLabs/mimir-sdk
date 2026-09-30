# Secret Scan Plan

## Progress Journal

- 2026-06-25 10:36:28 CEST: Created scan report for `/Users/true/Documents/Pipeline/CasterCorp/mimir-sdk`; starting full-history secrets audit in read-only mode except for this report file.
- 2026-06-25 10:36:50 CEST: Established scan scope: 334 commits reachable from all refs; local branches are `main`, `codex/replay-feed-integrity-sdk`, `feat/pumpswap`, and `fix/single-source-twap-resume-impl`. Working tree already had unrelated modified/untracked files; only this report will be edited.
- 2026-06-25 10:38:41 CEST: Started full-history scan over unique blobs with commit/path mapping, covering RPC keys, Solana key material, mnemonics, database/service credentials, operator-sensitive identifiers, and committed env/config values.
- 2026-06-25 10:42:32 CEST: Broad scan completed: 334 commits, 2,558 unique blobs, and 371 current working-tree files scanned. Initial broad rules produced 2,841 secret-shaped candidates plus 21 review candidates, so triage/refinement is required before final scrub commands. Temporary scan JSON was overwritten to remove source-line context and retain only redacted evidence.
- 2026-06-25 10:47:33 CEST: Refined scan with BIP39 validation completed; it reduced base58 false positives but still matched public JSON fields containing `token` such as token mints/vaults and transaction signatures. Tightening config-key rules to credential-shaped names only.
- 2026-06-25 10:56:33 CEST: Strict scan completed: 334 commits, 2,558 unique blobs, 371 current working-tree files, BIP39 English wordlist validation, and targeted provider/key cross-checks. Result: zero actual secrets found in committed history.

## Findings

No actual secret was found in committed history. Removed working-tree-only
artifacts are not retained as active repository evidence.

### Review Flags, Not Secrets

| # | sensitive type | file path | redacted identifier | CURRENT or HISTORY-ONLY | # commits affected |
|---:|---|---|---|---|---:|
| R1 | Mainnet provider config metadata; public-looking Pyth provider account/program identifiers, no embedded RPC key | `reports/provider-account-live-config-mainnet-sol-usd.json:14` and `:16` | `7UVi...jLiE`, `rec5...LtFJ` | CURRENT | 66 commits containing the file; introduced by `58268bf4d1f1bdbf1ff85d92ebe488a52d5db570` |

### False Positives Explicitly Cleared

- Alchemy history mentions: committed `alchemy.com/v2` segments are placeholders such as `**...**`; no committed non-placeholder Alchemy key was found.
- Helius history mentions: domains are present in reports, but no committed `api-key=`/`key=` value was extracted.
- Literal `9Qp` occurrences are transaction signatures or lookup-table identifiers, not a full operator wallet public key.
- No committed FluxRPC key, generic `?key=`/`api-key=` URL credential, PostgreSQL/Redis/MySQL password URL, AWS key, bearer/JWT/API-token prefix, Solana 64-byte keypair array, base58 private-key-context value, or BIP39 mnemonic was found.

## Scrub Plan

### Committed-History Scrub

No committed-history scrub is required for actual secrets based on this scan. Do not run a history rewrite just to replace placeholder `/***` Alchemy URLs.

`git filter-repo` check result: not installed (`git: 'filter-repo' is not a git command`). If a later review finds a committed secret, use a disposable clone and install locally, not globally:

```bash
cd /tmp
python3 -m venv git-filter-repo-venv
/tmp/git-filter-repo-venv/bin/pip install git-filter-repo
```

Safe generic replacement file for future keyed-RPC/service URL scrubs, to create outside the repo. It contains regexes only, not the full leaked key:

```text
regex:https://[^\s"'<>)]*alchemy\.com/v2/[A-Za-z0-9_-]{16,}==>REDACTED_ALCHEMY_RPC_URL
regex:https://[^\s"'<>)]*(?:helius-rpc\.com|rpc\.helius\.xyz)[^\s"'<>)]*(?:api-key|key)=[A-Za-z0-9._-]{8,}==>REDACTED_HELIUS_RPC_URL
regex:https://[^\s"'<>)]*fluxrpc\.com[^\s"'<>)]*key=[A-Za-z0-9._-]{8,}==>REDACTED_FLUXRPC_URL
regex:https://[^\s"'<>)]*\?(?:[^\s"'<>)]*&)?(?:api-key|api_key|apikey|key|access-token|access_token|token)=[A-Za-z0-9._~+/=-]{8,}==>REDACTED_KEYED_URL
regex:(?:postgres(?:ql)?|mysql|redis|rediss)://[^:@/\s"']+:[^@/\s"']+@[^\s"']+==>REDACTED_SERVICE_URL
```

If needed later:

```bash
cd /path/to/disposable/mimir-sdk-clone
/tmp/git-filter-repo-venv/bin/git-filter-repo --replace-text /tmp/mimir-sdk-replacements.txt
git for-each-ref --format='delete %(refname)' refs/original | git update-ref --stdin
git reflog expire --expire=now --all
git gc --prune=now --aggressive
```

Optional path purge if the mainnet metadata file is deemed too sensitive for a public repo despite not containing credentials:

```bash
cd /path/to/disposable/mimir-sdk-clone
/tmp/git-filter-repo-venv/bin/git-filter-repo --path reports/provider-account-live-config-mainnet-sol-usd.json --invert-paths
```

Fallbacks if `git-filter-repo` is unavailable:

```bash
# BFG fallback, if bfg.jar is already available locally; Java is present.
java -jar /path/to/bfg.jar --replace-text /tmp/mimir-sdk-replacements.txt /path/to/disposable/mimir-sdk-clone

# Last-resort git-filter-branch fallback; slow and only for a disposable clone.
cd /path/to/disposable/mimir-sdk-clone
git filter-branch --force --tree-filter '
  find . -type f -not -path "./.git/*" -print0 |
    xargs -0 perl -0pi -e "s#https://[^\\s\"<>)]*alchemy\\.com/v2/[A-Za-z0-9_-]{16,}#REDACTED_ALCHEMY_RPC_URL#g; s#(?:postgres(?:ql)?|mysql|redis|rediss)://[^:@/\\s\"'\\'' ]+:[^@/\\s\"'\\'' ]+@[^\\s\"'\\'' ]+#REDACTED_SERVICE_URL#g"
' -- --all
git for-each-ref --format="delete %(refname)" refs/original | git update-ref --stdin
git reflog expire --expire=now --all
git gc --prune=now --aggressive
```

## Verification Coverage

- Reachable commits scanned: 334 across `main`, `codex/replay-feed-integrity-sdk`, `feat/pumpswap`, and `fix/single-source-twap-resume-impl`.
- Unique historical blobs scanned: 2,558.
- Current tracked plus untracked working-tree files scanned: 371, excluding this report file.
- BIP39 mnemonic validation used the official English 2,048-word list from `bitcoin/bips`.
- Direct all-history keyword cross-checks covered:
  - Alchemy: `alchemy.com/v2`, `*.g.alchemy.com`
  - Helius: `helius-rpc.com`, `rpc.helius.xyz`, `api-key=`
  - FluxRPC: `fluxrpc.com`
  - Generic URL credentials: `api-key`, `api_key`, `apikey`, `key`, `access-token`, `access_token`, `token`
  - Database/service auth URLs: PostgreSQL, MySQL, Redis, Rediss with password userinfo
  - AWS access key IDs: `AKIA`, `ASIA`
  - Bearer/JWT/API-token families: GitHub, GitLab, Slack, Stripe, SendGrid-style prefixes
  - Solana key material: 64-byte arrays, base58 private-key-context candidates, BIP39 seed phrases
  - Operator-sensitive markers: literal `9Qp`, operator/mover/mainnet review paths
- Empty actual-secret categories in committed history: FluxRPC, Helius API keys, generic keyed URLs, DB/service URLs with passwords, AWS keys, bearer/JWT/service tokens, Solana private key arrays, base58 private-key-context strings, BIP39 mnemonics.

## Verdict

- CURRENT-TREE CLEAN: yes for actual secrets covered by this scan.
- HISTORY CLEAN: yes for actual secrets; review-sensitive mainnet metadata remains in `reports/provider-account-live-config-mainnet-sol-usd.json`.
- PUSH-READY AS-IS (private): yes for actual secrets covered by this scan.
- PUBLIC-READY AFTER SCRUB: history needs no secret scrub based on this scan.
- SECRETS TO ROTATE: none recorded by this repository scan.
