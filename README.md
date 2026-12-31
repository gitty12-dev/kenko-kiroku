# 健康記録（Android用アプリ）

`main` ブランチの健康記録（https://gitty12-dev.github.io/kenko-kiroku/ ）をAndroidアプリとして開き、Health Connect から体重・歩数・運動・睡眠を読み取るための殻です。

- 画面はインターネット上の健康記録をそのまま開くので、画面の更新にアプリの入れ直しはいりません
- Health Connect を読む部分は `android/app/src/main/java/.../KenkoHealthPlugin.kt`（読むだけで書き込みはしない）
- 取り込んだ値を記録に重ねる処理は `main` ブランチの `hc.js`
- 記録はアプリの中（このアプリの保存領域）に保存されます。Chromeで使っていた健康記録とは別の場所なので、最初に「記録をコピー」→「貼り付けた内容を読み込む」で移します

## 組み立て

このブランチに push すると GitHub Actions が APK を作り、成果物（kenko-kiroku-apk）として置きます。今はデバッグ用の署名なので、組み立てるたびに署名が変わります。アプリそのものを入れ直すときは、先に記録を書き出してください。
