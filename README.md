# Travel Memory

世界地図上で旅行ルートを作り、移動アイコン、写真を組み合わせてMP4/GIF動画として書き出すWebアプリです。Firebase・Mapbox・Remotionによる動画書き出しまで実装済みです(動画クリップの取り込みは未対応)。

## 開発環境

- Next.js App Router / TypeScript / Tailwind CSS
- Firebase Auth / Firestore / Storage
- Mapbox GL JS
- Remotion（MP4生成）
- Vitest / Testing Library
- Codexプロジェクトエージェント
- ポートは3020を使う

## 必要な環境

- Node.js 20以上
- npm 10以上
- Firebaseプロジェクト
- Mapboxアクセストークン

## セットアップ

```bash
npm install
cp .env.local.example .env.local
npm run dev
```

`http://localhost:3000` を開きます。FirebaseとMapboxの値は `.env.local` に設定してください。秘密情報をリポジトリへコミットしないでください。

初回セットアップ時に、標準の移動アイコン7種をFirestoreへ登録します(Admin資格情報が必要)。

```bash
npm run seed:icons
```

動画書き出し機能を試すには、Remotionの構成を一度バンドルしてください(`npm run build`では自動実行されます)。

```bash
npm run bundle:remotion
```

## 確認コマンド

```bash
npm run check
npm run build
```

## 専門エージェント

- `architect`: 要件と全体設計
- `map_experience`: 地図・ルート・移動アニメーション
- `data_backend`: Firebase・データ・権限ルール
- `video_pipeline`: MP4の生成
- `ui_designer`: モバイルUIとアクセシビリティ
- `qa_reviewer`: 回帰・テスト・操作確認
- `security_reviewer`: 認証・権限・アップロード監査
- `copy_editor`: 文章構成・誤字脱字・表記ゆれ

Codexはルートの `AGENTS.md` をプロジェクト指示として読み、`.codex/agents/*.toml` をプロジェクト固有のカスタムエージェントとして利用します。

詳しい役割分担と実行順は [`docs/agents.md`](docs/agents.md) を参照してください。基本フローは、設計確認→担当別実装→品質・セキュリティ・校正の並行レビュー→親Codexによる統合→全検証です。
