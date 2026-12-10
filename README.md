<img src="./assets/radar.jpg" width="96" height="96" align="right" alt="个人信息雷达插画">

# 个人信息雷达

每天整理计算机、金融、新闻传媒实习，以及学院通知、校园福利和考研动态。打开日报即可查看新发现和可报名的机会。

**[下载安卓版（APK）](https://github.com/xiaozhongyusong/personal-radar/releases/latest/download/personal-radar-android.apk)** · [打开网页版](https://xiaozhongyusong.github.io/personal-radar/) · [查看所有版本](https://github.com/xiaozhongyusong/personal-radar/releases)

## 手机安装

安装包适用于 Android 8.0 及以上版本。

1. 在安卓手机浏览器中点上方的「下载安卓版」，然后打开下载完成的 APK。
2. 按系统提示安装。如果系统询问安装来源，允许当前浏览器安装应用。
3. 打开「个人信息雷达」，点击「开启提醒」，按提示允许通知和闹钟权限。

开启后，从北京时间 09:30 起，每 5 分钟提醒一次，直到当天的日报在安卓应用里成功打开。安卓版读取网页版的内容，日报在线更新后，刷新应用即可查看。

## 项目结构

| 入口 | 内容 |
| --- | --- |
| [网页首页](./index.html) · [界面资源](./assets/) | 日报界面、栏目筛选和插画 |
| [采集脚本](./update.py) | 搜索、筛选、去重并生成每期日报 |
| [日报归档](./data/history.json) | 已生成的历史日报 |
| [安卓源码](./android/) · [打包脚本](./android/build.ps1) | 手机端浏览和提醒 |
| [自动更新配置](./.github/workflows/daily.yml) | 定时运行采集并部署到 GitHub Pages |

日报计划每天北京时间 09:07 更新，09:37 检查是否需要补跑。 [查看更新记录](https://github.com/xiaozhongyusong/personal-radar/actions/workflows/daily.yml)
