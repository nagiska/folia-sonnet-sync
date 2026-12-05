# Android 社区歌词动画

在 Folia Android 中打开「设置 → 模组」，选择本机的兼容 ZIP 安装；安装后默认禁用。逐个确认启用，再到播放页的歌词样式选择器使用。禁用或卸载后样式从选择器移除，当前正在使用时回到默认样式。卸载不删除原 ZIP。

替换同一 ID 的内容会撤销原来的启用确认，须重新启用。重启后会恢复本机安装和确认状态；不把包本身或启用授权写进外观配置码或同步给其他设备。

Android 只接受数据包。外部内容不会当成 JavaScript、HTML、CSS 或地址加载，不能访问账号、原生桥或网络。现有桌面模组、音源模组和模组市场一键安装不属于首版范围。

## 制作兼容 ZIP

将[虹光样例的两个文件](./examples/android-aurora/)放在 ZIP 根目录，不要加外层文件夹、脚本或额外文件。限制为 32 KiB 的 ZIP、每个 JSON 解压后 4 KiB、本机最多 12 个包。

- [`mod.json`](./examples/android-aurora/mod.json)：仅 `format`（固定为 `folia-android-lyrics-v1`）、`id`（1–40 字符，小写 ASCII 字母/数字/连字符，以字母或数字开头）、`name`（1–80 字符，无控制字符）、`version`（三段数字版本）。
- [`animation.json`](./examples/android-aurora/animation.json)：仅 `effect`（固定为 `aurora`）、`hue`（起始色相 0–359）、`sweep`（扫过的色相角 0–360）、`glowPx`（辉光 0–24 像素）、`liftPx`（上浮 0–6 像素）。数值必须是整数。

若使用命令行，可在仓库根目录执行：

```bash
zip -j android-aurora.zip docs/folium/examples/android-aurora/mod.json docs/folium/examples/android-aurora/animation.json
```

播放器使用宿主的歌词时钟、字体和字幕层；它只把包里的四个数值交给内置的虹光渲染器。现阶段可以制作该效果的不同配色和动感变体，不能用包定义新的渲染代码。
