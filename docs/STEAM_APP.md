# Steam 版の配布と実機確認

[発売手続き](STORE.md#発売手続き) で取得した App ID と Windows・Linux のデポ番号を [app/store.json](../app/store.json) に入力する。手元で試すだけなら番号は不要。
オンラインを使う場合は [本番 D1 を準備](ONLINE.md) し、`api` に末尾の `/` を除いた公開先 URL を入れる。空欄のまま配布するとオンラインの項目は表示されない。

## Steam Cloud

Auto-Cloud では端末ごとの窓設定と復旧用の控えを同期から外す。古い控えで別の端末の進行を巻き戻さないため、次のファイルだけを指定する。

| Root | Subdirectory | Pattern | OS |
|---|---|---|---|
| `WinAppDataRoaming` | `ASCII LUMINESCENCE/save` | `save.json` | Windows |
| `LinuxXdgConfigHome` | `ASCII LUMINESCENCE/save` | `save.json` | Linux |

- Windows と Linux の保存先を Root Override で対応付ける。

## 持ち主が SteamPipe で配布する
1. 配布用のアプリを組み立てる。
   ```bash
   pnpm app:pack
   ```
2. SteamPipe に渡す設定ファイルを作る。
   ```bash
   node tools/app.mjs --steam
   ```
3. `STEAM_USER` にアカウント名を設定し、Steam にアップロードする。
   ```bash
   steamcmd +login "$STEAM_USER" +run_app_build "$PWD/.build/steam/app_build.vdf" +quit
   ```
4. Steamworks の起動の設定：Windows は `ascii-luminescence.exe`、Linux は `launch.sh`。

- 実行権限を保つため、Linux か macOS からアップロードする。
- Windows 版は未署名のため、直接配布すると SmartScreen の警告が出ることがある。

## 審査前に実機で確認すること

Windows と Steam Deck で Steam からインストールし、次を確認する。

- Steam から起動・終了でき、オーバーレイを閉じて操作に戻れる。Linux では配布した `launch.sh` を通ることも確認する。
- Windows で中断して同期を待ち、Deck で再開する。逆方向も試す。窓の大きさや全画面の設定が端末をまたいで変わらないことを確認する。
- パッドだけで遊び、引き金を戻した時の反応、振動、音の方向、混戦での文字の読みやすさと速度を [設計目標](DESIGN.md#演出と操作) に照らす。CI の CPU 描画では実機性能を判定できない。
- オンラインを有効にする場合は [本番 API](ONLINE.md) を確認し、接続できない状態でも探索できるか試す。
