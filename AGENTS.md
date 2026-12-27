# ASCII LUMINESCENCE — Codex の作業手順

まず [CLAUDE.md](CLAUDE.md) を読み、共通の開発ルールに従う。返事は日本語で書く。
Claude Code の hooks と権限設定は Codex では動かない。コミット前に自分で `pnpm check` を走らせ、
動きや見た目を変えたら `pnpm test` も走らせる。

## Codex Cloud

- セッションの始めと依存の変更後に、リポジトリのルートで `bash tools/cloud-setup.sh` を実行する。
- 新しいシェルでは `source .build/cloud-env.sh` で指定版の Node と pnpm を使う（例：`source .build/cloud-env.sh && pnpm check`）。
- 環境の用意と Claude Code Cloud との違いは [docs/OPERATIONS.md](docs/OPERATIONS.md) を参照。
