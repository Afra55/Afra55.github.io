(() => {
  "use strict";
  /** 由 registry/tools.json 生成，勿手改。运行: node tools/scripts/build-tool-registry.cjs */
  window.DEVTOOLS_REGISTRY = {
  "version": 1,
  "groups": [
    {
      "id": "time",
      "label": "时间",
      "tools": [
        "timestamp",
        "timediff",
        "cron",
        "countdown",
        "dateremind"
      ]
    },
    {
      "id": "color",
      "label": "颜色",
      "tools": [
        "ahex",
        "color",
        "eyedropper"
      ]
    },
    {
      "id": "encode",
      "label": "编码与生成",
      "tools": [
        "base64",
        "url",
        "hash",
        "xorenc",
        "morse",
        "password",
        "passvault",
        "uuid"
      ]
    },
    {
      "id": "data",
      "label": "数据格式",
      "tools": [
        "json",
        "yaml",
        "query",
        "apidebug"
      ]
    },
    {
      "id": "text",
      "label": "文本工具",
      "tools": [
        "text",
        "caseconv",
        "regex",
        "diff",
        "markdown",
        "mdread",
        "mathedit",
        "mdslides",
        "memo",
        "mdm",
        "docfmt"
      ]
    },
    {
      "id": "gif",
      "label": "GIF",
      "tools": [
        "gifmaker",
        "v2g",
        "gifc",
        "gife",
        "gifm",
        "gifx"
      ]
    },
    {
      "id": "video",
      "label": "视频",
      "tools": [
        "vsplit",
        "vtrim",
        "vidkit",
        "audio",
        "vplay",
        "mediafmt"
      ]
    },
    {
      "id": "blackbox",
      "label": "黑盒",
      "tools": [
        "vbb",
        "gifbb",
        "giftest"
      ]
    },
    {
      "id": "image",
      "label": "图片",
      "tools": [
        "imgpreview",
        "whiteboard",
        "imgkit",
        "imgtrim",
        "imgrecolor",
        "textimg",
        "imgtext",
        "sharecard",
        "phlogo",
        "nokiasms",
        "imgb64",
        "qrcode"
      ]
    },
    {
      "id": "convert",
      "label": "换算",
      "tools": [
        "units",
        "coord",
        "ipgeo",
        "numbase"
      ]
    },
    {
      "id": "fun",
      "label": "趣味",
      "tools": [
        "wheel",
        "ruler",
        "muyu",
        "piano",
        "minigames",
        "sandspiel",
        "ambient"
      ]
    },
    {
      "id": "learn",
      "label": "学习",
      "tools": [
        "enspeak",
        "animalearn",
        "insectearn",
        "plantearn",
        "colorearn",
        "numearn",
        "shapeearn",
        "vehicleearn",
        "fruitearn",
        "vegearn",
        "bodyearn",
        "weatherearn",
        "jobearn",
        "thingearn",
        "foodearn",
        "sportsearn",
        "homeearn"
      ]
    },
    {
      "id": "health",
      "label": "健康",
      "tools": [
        "acupoint",
        "healthread"
      ]
    },
    {
      "id": "device",
      "label": "设备",
      "tools": [
        "lanshare",
        "lanboard",
        "adb",
        "ffbridge",
        "ytdlp",
        "gitbridge",
        "fileunlock",
        "forcepurge"
      ]
    },
    {
      "id": "site",
      "label": "站点",
      "tools": [
        "about",
        "sitenav",
        "setup",
        "envkit",
        "feedbackhub"
      ]
    },
    {
      "id": "animation",
      "label": "动画",
      "tools": [
        "interpolator"
      ]
    }
  ],
  "meta": {
    "timestamp": {
      "name": "时间戳",
      "aliases": [
        "时间",
        "timestamp",
        "date"
      ]
    },
    "timediff": {
      "name": "时间差",
      "aliases": [
        "时差",
        "diff time"
      ]
    },
    "cron": {
      "name": "Cron",
      "aliases": [
        "定时",
        "crontab"
      ]
    },
    "countdown": {
      "name": "倒计时",
      "aliases": [
        "timer",
        "countdown",
        "计时",
        "闹钟",
        "清单倒计时"
      ]
    },
    "dateremind": {
      "name": "日期提醒",
      "aliases": [
        "remind",
        "calendar",
        "生日",
        "农历",
        "节日",
        "提醒",
        "闹铃"
      ]
    },
    "ahex": {
      "name": "AHEX",
      "aliases": [
        "颜色",
        "alpha"
      ]
    },
    "color": {
      "name": "颜色互转",
      "aliases": [
        "rgb",
        "hex",
        "hsl"
      ]
    },
    "eyedropper": {
      "name": "屏幕取色",
      "aliases": [
        "取色",
        "eyedropper"
      ]
    },
    "password": {
      "name": "密码生成",
      "aliases": [
        "password",
        "随机密码"
      ]
    },
    "passvault": {
      "name": "本地密码库",
      "aliases": [
        "passvault",
        "密码库",
        "密码管理",
        "保险柜",
        "vault",
        "凭据",
        "账号密码"
      ]
    },
    "base64": {
      "name": "Base64",
      "aliases": [
        "编码",
        "b64"
      ]
    },
    "imgb64": {
      "name": "图片 Base64",
      "aliases": [
        "图片编码",
        "base64图片",
        "图片解码"
      ]
    },
    "imgrecolor": {
      "name": "图片换色",
      "aliases": [
        "换底色",
        "证件照",
        "背景替换",
        "recolor"
      ]
    },
    "url": {
      "name": "URL",
      "aliases": [
        "encode",
        "decode"
      ]
    },
    "hash": {
      "name": "Hash",
      "aliases": [
        "md5",
        "sha"
      ]
    },
    "xorenc": {
      "name": "XOR 加解密",
      "aliases": [
        "xor",
        "异或",
        "xorenc",
        "半段加密",
        "jiami"
      ]
    },
    "morse": {
      "name": "摩斯密码",
      "aliases": [
        "摩尔斯",
        "morse",
        "morse code",
        "电码",
        "摩斯"
      ]
    },
    "uuid": {
      "name": "UUID",
      "aliases": [
        "guid"
      ]
    },
    "json": {
      "name": "JSON",
      "aliases": [
        "格式化",
        "压缩"
      ]
    },
    "yaml": {
      "name": "YAML",
      "aliases": [
        "yml"
      ]
    },
    "sharecard": {
      "name": "代码卡片",
      "aliases": [
        "分享",
        "卡片"
      ]
    },
    "phlogo": {
      "name": "P站风 Logo",
      "aliases": [
        "ph",
        "logo",
        "logoly",
        "pornhub",
        "p站",
        "双色logo",
        "黄黑"
      ]
    },
    "nokiasms": {
      "name": "诺基亚短信",
      "aliases": [
        "nokia",
        "zzkia",
        "3310",
        "短信",
        "诺基亚",
        "怀旧"
      ]
    },
    "query": {
      "name": "Query / JWT",
      "aliases": [
        "jwt",
        "token",
        "query"
      ]
    },
    "apidebug": {
      "name": "API 调试",
      "aliases": [
        "api",
        "rest",
        "http",
        "curl",
        "请求调试",
        "接口调试",
        "hoppscotch",
        "postman"
      ]
    },
    "text": {
      "name": "文本",
      "aliases": [
        "统计",
        "去重"
      ]
    },
    "caseconv": {
      "name": "命名转换",
      "aliases": [
        "驼峰",
        "snake",
        "case"
      ]
    },
    "regex": {
      "name": "正则",
      "aliases": [
        "regexp",
        "正则表达式"
      ]
    },
    "diff": {
      "name": "文本比对",
      "aliases": [
        "对比",
        "差异",
        "diff",
        "compare",
        "比对"
      ]
    },
    "qrcode": {
      "name": "二维码",
      "aliases": [
        "qr",
        "扫码",
        "条形码",
        "barcode",
        "ean",
        "摄像头"
      ]
    },
    "gifmaker": {
      "name": "多图合成 GIF",
      "aliases": [
        "gif",
        "动图",
        "合成",
        "拼图"
      ]
    },
    "v2g": {
      "name": "视频转 GIF",
      "aliases": [
        "视频",
        "webp",
        "ffmpeg",
        "转gif"
      ]
    },
    "gifx": {
      "name": "GIF 拆帧",
      "aliases": [
        "拆帧",
        "转webm",
        "逐帧"
      ]
    },
    "gifc": {
      "name": "GIF 压缩",
      "aliases": [
        "压缩gif",
        "缩小体积"
      ]
    },
    "gife": {
      "name": "GIF 编辑",
      "aliases": [
        "裁剪",
        "去黑边",
        "删帧",
        "删中间"
      ]
    },
    "gifm": {
      "name": "GIF 合并",
      "aliases": [
        "拼接",
        "合并gif"
      ]
    },
    "vsplit": {
      "name": "视频切分",
      "aliases": [
        "切分",
        "vsplit",
        "视频"
      ]
    },
    "vbb": {
      "name": "黑盒 GIF",
      "aliases": [
        "黑盒",
        "vbb",
        "批量切分",
        "blackbox",
        "6mb",
        "视频转gif"
      ]
    },
    "gifbb": {
      "name": "GIF 压黑盒",
      "aliases": [
        "已有gif",
        "gif压缩",
        "压黑盒",
        "gifbb",
        "6mb gif"
      ]
    },
    "vtrim": {
      "name": "视频修剪",
      "aliases": [
        "修剪",
        "裁剪",
        "vtrim"
      ]
    },
    "vidkit": {
      "name": "视频工具",
      "aliases": [
        "视频转换",
        "视频压缩",
        "转码",
        "vidkit",
        "保画质"
      ]
    },
    "vplay": {
      "name": "视频播放",
      "aliases": [
        "播放",
        "预览",
        "vplay",
        "player"
      ]
    },
    "audio": {
      "name": "音频处理",
      "aliases": [
        "音频",
        "音量",
        "抽音轨",
        "audio"
      ]
    },
    "imgpreview": {
      "name": "图片预览",
      "aliases": [
        "多图",
        "叠图",
        "对比",
        "preview",
        "图层",
        "imgpreview"
      ]
    },
    "whiteboard": {
      "name": "画板",
      "aliases": [
        "白板",
        "涂鸦",
        "手绘",
        "excalidraw",
        "whiteboard",
        "sketch"
      ]
    },
    "imgkit": {
      "name": "图片工具",
      "aliases": [
        "裁剪",
        "压缩",
        "水印",
        "拼接",
        "mozjpeg",
        "avif",
        "oxipng",
        "高质量",
        "批量压缩"
      ]
    },
    "imgtrim": {
      "name": "去色边",
      "aliases": [
        "裁边",
        "去白边",
        "去黑边",
        "trim",
        "纯色边",
        "imgtrim"
      ]
    },
    "textimg": {
      "name": "文字转图片",
      "aliases": [
        "文转图",
        "海报",
        "卡片",
        "carbon",
        "text to image"
      ]
    },
    "imgtext": {
      "name": "图片转文字",
      "aliases": [
        "ocr",
        "识字",
        "图转文",
        "tesseract"
      ]
    },
    "units": {
      "name": "单位换算",
      "aliases": [
        "长度",
        "质量"
      ]
    },
    "coord": {
      "name": "坐标系互转",
      "aliases": [
        "gps",
        "坐标",
        "gcj",
        "wgs"
      ]
    },
    "ipgeo": {
      "name": "IP 信息",
      "aliases": [
        "ip",
        "ipgeo",
        "ip地址",
        "公网ip",
        "地理位置",
        "geoip",
        "查ip",
        "我的ip",
        "asn",
        "运营商"
      ]
    },
    "acupoint": {
      "name": "穴位图",
      "aliases": [
        "穴位",
        "经络",
        "针灸",
        "acupoint",
        "361",
        "奇穴"
      ]
    },
    "healthread": {
      "name": "健康阅读",
      "aliases": [
        "养生",
        "功法",
        "金刚功",
        "长寿功",
        "张至顺",
        "健康文章",
        "阅读"
      ]
    },
    "numbase": {
      "name": "进制转换",
      "aliases": [
        "二进制",
        "十六进制"
      ]
    },
    "wheel": {
      "name": "大转盘",
      "aliases": [
        "转盘",
        "抽奖",
        "wheel",
        "随机",
        "lottery"
      ]
    },
    "markdown": {
      "name": "Markdown",
      "aliases": [
        "md",
        "预览"
      ]
    },
    "mdread": {
      "name": "MD 阅读",
      "aliases": [
        "阅读页",
        "mdread",
        "专注阅读",
        "markdown阅读",
        "读md"
      ],
      "launchUrl": "./mdread/?fresh=1"
    },
    "memo": {
      "name": "备忘录",
      "aliases": [
        "笔记",
        "剪贴板",
        "memo",
        "note",
        "便签"
      ]
    },
    "ruler": {
      "name": "直尺",
      "aliases": [
        "标尺",
        "刻度",
        "ruler",
        "测量",
        "全屏"
      ]
    },
    "muyu": {
      "name": "木鱼",
      "aliases": [
        "敲木鱼",
        "电子木鱼",
        "功德",
        "muyu",
        "woodfish",
        "冥想"
      ]
    },
    "piano": {
      "name": "在线钢琴",
      "aliases": [
        "钢琴",
        "piano",
        "键盘",
        "弹奏",
        "midi",
        "琴键",
        "电子琴",
        "soundfont"
      ]
    },
    "minigames": {
      "name": "摸鱼 & 解压",
      "aliases": [
        "摸鱼",
        "解压",
        "小游戏",
        "2048",
        "贪吃蛇",
        "flappy",
        "打地鼠",
        "泡泡纸",
        "pop-it",
        "popit",
        "升空气泡",
        "键盘音",
        "minigames",
        "game"
      ]
    },
    "sandspiel": {
      "name": "落沙沙盒",
      "aliases": [
        "sandspiel",
        "落沙",
        "粉末",
        "沙子",
        "powder",
        "sandbox",
        "沙盘",
        "元胞"
      ]
    },
    "ambient": {
      "name": "环境音库",
      "aliases": [
        "环境音",
        "白噪音",
        "ambient",
        "moodist",
        "雨声",
        "自然",
        "专注",
        "放松",
        "soundscape"
      ]
    },
    "enspeak": {
      "name": "日常开口",
      "aliases": [
        "英语",
        "口语",
        "开口",
        "enspeak",
        "english",
        "speak",
        "话题岛",
        "跟读"
      ]
    },
    "animalearn": {
      "name": "认动物",
      "aliases": [
        "动物",
        "认动物",
        "animal",
        "animals",
        "闪卡",
        "幼儿",
        "animalearn",
        "动物英语"
      ]
    },
    "insectearn": {
      "name": "认昆虫",
      "aliases": [
        "昆虫",
        "认昆虫",
        "insect",
        "insects",
        "insectearn",
        "虫子",
        "闪卡"
      ]
    },
    "plantearn": {
      "name": "认植物",
      "aliases": [
        "植物",
        "认植物",
        "plant",
        "plants",
        "plantearn",
        "花草",
        "闪卡"
      ]
    },
    "colorearn": {
      "name": "认颜色",
      "aliases": [
        "颜色",
        "认颜色",
        "color",
        "colours",
        "colorearn",
        "色彩",
        "闪卡"
      ]
    },
    "numearn": {
      "name": "认数字",
      "aliases": [
        "数字",
        "认数字",
        "number",
        "numbers",
        "numearn",
        "数数",
        "闪卡"
      ]
    },
    "adb": {
      "name": "ADB 工具",
      "aliases": [
        "安卓",
        "android",
        "设备",
        "adb"
      ],
      "desktopOnly": true
    },
    "lanshare": {
      "name": "局域网互传",
      "aliases": [
        "互传",
        "传文件",
        "lan",
        "share",
        "webrtc",
        "局域网"
      ]
    },
    "lanboard": {
      "name": "局域网看板",
      "aliases": [
        "看板",
        "白板",
        "lanboard",
        "公共白板",
        "大厅"
      ]
    },
    "ffbridge": {
      "name": "FFmpeg 本机桥",
      "aliases": [
        "本机桥",
        "ffbridge",
        "批量转码"
      ],
      "desktopOnly": true
    },
    "ytdlp": {
      "name": "yt-dlp",
      "aliases": [
        "ytdlp",
        "youtube-dl",
        "下载视频",
        "b站",
        "youtube",
        "解析"
      ],
      "desktopOnly": true
    },
    "gitbridge": {
      "name": "Git 可视化",
      "aliases": [
        "git",
        "gitbridge",
        "分支",
        "merge",
        "提交图",
        "版本控制"
      ],
      "desktopOnly": true
    },
    "fileunlock": {
      "name": "文件占用解锁",
      "aliases": [
        "占用",
        "被占用",
        "解锁",
        "文件被占用",
        "解除占用",
        "unlock",
        "handle",
        "lock"
      ],
      "desktopOnly": true,
      "winOnly": true
    },
    "forcepurge": {
      "name": "强制安全删除",
      "aliases": [
        "安全删除",
        "强制删除",
        "彻底删除",
        "不可恢复",
        "粉碎文件",
        "shred",
        "purge",
        "wipe"
      ],
      "desktopOnly": true,
      "winOnly": true
    },
    "mdm": {
      "name": "Markdown 文档管理",
      "aliases": [
        "markdown",
        "md",
        "文档",
        "笔记",
        "mdm",
        "docs",
        "知识库"
      ],
      "desktopOnly": true
    },
    "docfmt": {
      "name": "文档互转",
      "aliases": [
        "文档转换",
        "docfmt",
        "pandoc",
        "转markdown",
        "docx",
        "格式互转"
      ],
      "desktopOnly": true
    },
    "mediafmt": {
      "name": "媒体互转",
      "aliases": [
        "媒体转换",
        "mediafmt",
        "视频转换",
        "音频转换",
        "图片转换",
        "转码"
      ],
      "desktopOnly": true
    },
    "feedbackhub": {
      "name": "评价汇总",
      "aliases": [
        "评价",
        "评论",
        "反馈",
        "giscus",
        "discussions",
        "feedback",
        "reviews"
      ]
    },
    "about": {
      "name": "实用小工具合集",
      "aliases": [
        "about",
        "介绍",
        "目录",
        "主题",
        "帮助",
        "总览",
        "关于"
      ]
    },
    "setup": {
      "name": "安装本机工具",
      "aliases": [
        "帮助",
        "安装",
        "nodejs",
        "node",
        "adb",
        "ffmpeg",
        "配置",
        "小白",
        "setup",
        "教程"
      ]
    },
    "envkit": {
      "name": "环境管家",
      "aliases": [
        "envkit",
        "一键安装",
        "升级",
        "环境",
        "bootstrap",
        "依赖"
      ],
      "desktopOnly": true
    },
    "mathedit": {
      "name": "公式编辑",
      "aliases": [
        "math",
        "latex",
        "公式",
        "数学公式",
        "mathlive",
        "tex"
      ]
    },
    "mdslides": {
      "name": "MD 幻灯片",
      "aliases": [
        "ppt",
        "slides",
        "reveal",
        "slidev",
        "演示",
        "幻灯片",
        "markdown ppt"
      ]
    },
    "sitenav": {
      "name": "外链导航",
      "aliases": [
        "导航",
        "nav",
        "外链",
        "收藏夹",
        "站点导航",
        "卡片"
      ]
    },
    "shapeearn": {
      "name": "认形状",
      "aliases": [
        "形状",
        "认形状",
        "shape",
        "shapes",
        "shapeearn",
        "几何",
        "闪卡"
      ]
    },
    "vehicleearn": {
      "name": "认交通",
      "aliases": [
        "交通",
        "认交通",
        "vehicle",
        "vehicles",
        "vehicleearn",
        "汽车",
        "闪卡"
      ]
    },
    "fruitearn": {
      "name": "认水果",
      "aliases": [
        "水果",
        "认水果",
        "fruit",
        "fruits",
        "fruitearn",
        "闪卡"
      ]
    },
    "vegearn": {
      "name": "认蔬菜",
      "aliases": [
        "认蔬菜",
        "vegearn",
        "蔬菜",
        "认蔬菜",
        "vegetable",
        "veggies",
        "闪卡"
      ]
    },
    "bodyearn": {
      "name": "认身体",
      "aliases": [
        "认身体",
        "bodyearn",
        "身体",
        "认身体",
        "body",
        "人体",
        "闪卡"
      ]
    },
    "weatherearn": {
      "name": "认天气",
      "aliases": [
        "认天气",
        "weatherearn",
        "天气",
        "认天气",
        "weather",
        "闪卡"
      ]
    },
    "jobearn": {
      "name": "认职业",
      "aliases": [
        "认职业",
        "jobearn",
        "职业",
        "认职业",
        "job",
        "jobs",
        "career",
        "闪卡"
      ]
    },
    "thingearn": {
      "name": "认用品",
      "aliases": [
        "认用品",
        "thingearn",
        "用品",
        "认用品",
        "things",
        "日常用品",
        "闪卡"
      ]
    },
    "foodearn": {
      "name": "认食物",
      "aliases": [
        "认食物",
        "foodearn",
        "食物",
        "认食物",
        "food",
        "foods",
        "闪卡"
      ]
    },
    "sportsearn": {
      "name": "认运动",
      "aliases": [
        "认运动",
        "sportsearn",
        "运动",
        "认运动",
        "sport",
        "sports",
        "闪卡"
      ]
    },
    "homeearn": {
      "name": "认家具",
      "aliases": [
        "认家具",
        "homeearn",
        "家具",
        "认家具",
        "home",
        "furniture",
        "闪卡"
      ]
    },
    "interpolator": {
      "name": "动画插值器",
      "aliases": [
        "插值器",
        "interpolator",
        "animator",
        "弹簧",
        "spring"
      ]
    },
    "giftest": {
      "name": "测试 GIF",
      "aliases": [
        "测试gif",
        "黑盒测试",
        "giftest",
        "体积测试"
      ]
    }
  },
  "about": {
    "timestamp": "秒/毫秒时间戳与日期互转，支持本地时区与 UTC。",
    "timediff": "计算两个时间点的差值，支持时间戳或日期字符串。",
    "cron": "解析 Cron 表达式并预览接下来的触发时间。",
    "countdown": "多步骤倒计时清单：内容即时保存，可收藏整份列表；到点全屏提醒并可响铃震动。",
    "dateremind": "生日、节日与重要日期提醒：阳历/农历、每年或一次；打开本站时全屏提醒，支持 JSON/ICS 导入导出。",
    "ahex": "Android AARRGGBB 颜色与通道滑块互转。",
    "color": "HEX / RGB / HSL 颜色格式互转与预览。",
    "eyedropper": "屏幕取色（需浏览器 EyeDropper 支持）。",
    "password": "可配置字符集与长度的本地随机密码。",
    "passvault": "浏览器本地加密密码库（Web Crypto AES-GCM）：可选绑定本机文件夹（仿备忘录）；可导出加密备份；局域网互传页可可选添加本库。",
    "base64": "文本 Base64 编码与解码。",
    "imgb64": "图片与 Base64 Data URL 互转：选图编码，或粘贴 Base64 解码预览并下载。",
    "imgrecolor": "图片换色 / 证件照换底色：点图取色（或调色板）→ 替换为新色，实时预览，支持一寸/两寸等裁剪并导出 PNG。",
    "url": "URL 编码 / 解码。",
    "hash": "本地计算 MD5、SHA-256。",
    "xorenc": "半段 XOR 加解密：文本与文件，可自定义两个密钥（默认 4/7）。",
    "morse": "摩尔斯电码与文本互转；底部含从零读懂 ·/- 电码的新手教程。",
    "uuid": "生成 UUID / GUID。",
    "json": "JSON 校验、修复、美化与压缩；编辑区语法着色。",
    "yaml": "YAML 与 JSON 互转、校验。",
    "sharecard": "代码/JSON 生成分享卡片图。",
    "phlogo": "P 站风双色 Logo：两段文字 + 圆角色块，可改颜色/字号，导出 PNG 或 SVG。参考 bestony/logoly。",
    "nokiasms": "诺基亚 3310 短信截图生成器：本地 Canvas 绘制，可改运营商/时间/倾斜机身。灵感来自 dcalsky/zzkia。",
    "query": "Query 字符串与 JWT 解析查看。",
    "apidebug": "本地 REST 调试：方法/URL/Header/Cookie/Body，收藏可打标签并搜索筛选；请求 ↔ cURL 互转。勾选经桥时发送会自动唤起统一桥；响应支持一键复制与 JSON 着色。",
    "text": "文本统计、去重、大小写等处理。",
    "caseconv": "驼峰 / snake / kebab 等命名风格转换。",
    "regex": "正则匹配测试、捕获分组；默认可点选的 Regex Vis 可视化编辑，另附本地 Regulex 只读铁路图。",
    "diff": "两段文本并排/合并比对，高亮增删改；可忽略空白、隐藏相同行。",
    "qrcode": "生成二维码；摄像头/选图识别 QR 与常见条码；同框多个码会全部列出并框出；可打开独立扫码页并加到安卓桌面。",
    "markdown": "Markdown 预览。",
    "mdread": "专注预览单篇 Markdown：打开/拖入/粘贴，可加到桌面；本地处理不上传。点击侧栏只打开新窗口，不占用当前工具页。",
    "memo": "本地备忘录：类型筛选（图/视频/文本等）、日期「今天到某日」、#标签、导入导出；可到局域网互传页可选添加导出包。",
    "gifmaker": "多张静态图合成 GIF，可调帧时长、宽度、质量与水印。",
    "v2g": "本地把视频转为 GIF 或动画 WebP；默认 60FPS / 宽1280 / gifski 100，可再改帧率宽度与亮度（≤10MB 黑盒见「黑盒」分类）。",
    "gifx": "GIF 拆成逐帧图片打包下载，或导出为 WebM 视频。",
    "gifc": "上传已有 GIF 按档位压缩体积，可继续压一轮。",
    "gife": "拖进度选保留段、红段删中间；默认只裁时长不裁画面，裁剪画面/去黑边可选；只改时长走原文件删帧（不套黑盒 10MB）。",
    "gifm": "按顺序拼接多条 GIF 为一条长动图（各段宽高需一致）。",
    "vsplit": "预览打点切分视频片段，支持全屏标记与打包下载（黑盒 GIF 见「黑盒」分类）。",
    "vbb": "一键出 ≤10MB 黑盒 GIF：默认先最高整除帧·420；≤10s 守画质≥80 再降宽/降帧，更长片保帧可低于80。可选「画质优先」全程守≥80。可多选/裁切，全程本地。",
    "gifbb": "多选已有 GIF，按黑盒规则压至 ≤10MB；已符合体积要求的会跳过。",
    "vtrim": "修剪片头片尾、裁边框/旋转；网页 FFmpeg，手机可用；安卓可系统分享存相册。",
    "vidkit": "视频格式转换与高观感压缩；有本机桥走系统 FFmpeg（极致保画质 / H.265），无桥用网页 FFmpeg 保底。",
    "vplay": "本地视频预览：滚轮缩放、拖拽移动、↻ 旋转 90°、双击暂停/播放，双指捏合缩放；截图跟随当前旋转。",
    "audio": "修剪、音量、抽音轨；网页 FFmpeg 保底，电脑批量请用本机桥。",
    "imgpreview": "多图叠放预览：拖拽定位、滚轮无极缩放、透明度与层级、边缘吸附对齐；底部缩略图快速选中。",
    "whiteboard": "本地手绘白板（Excalidraw）：无限画布，自动存浏览器，可导出 PNG / SVG / .excalidraw。",
    "imgkit": "图片压缩（mozjpeg/AVIF/oxipng 高质量档）、裁剪、水印、拼接。",
    "imgtrim": "裁掉图片四周纯色边框（白/黑/其它单色），从各边向内直到出现其它颜色；支持多选。",
    "textimg": "文字/Markdown/代码生成分享图。",
    "imgtext": "本地 OCR 图片转文字（Tesseract）。",
    "units": "长度、质量等常用单位换算。",
    "coord": "WGS84 / GCJ-02 / BD-09 等坐标系互转。",
    "ipgeo": "查询本机公网 IP 或任意地址：国家/城市/邮编、运营商与 ASN、时区货币等详尽字段；Leaflet + OpenStreetMap 钉点（免 Key）。多源合并，会话缓存。",
    "numbase": "二、八、十、十六进制互转。",
    "wheel": "大转盘：自定义分块、比例与文字，按权重随机停针；可开关旋转音效与结果语音播报。",
    "ruler": "屏幕直尺：四边刻度、十字准线，可全屏；厘米/毫米按本机 PPI 自动估算，可手动微调。",
    "muyu": "敲木鱼：jwenjian/wooden-fish 造型与音效；次数本机永久累加，可全屏，空格键敲击。",
    "piano": "在线钢琴：VirtualPiano 字母谱 / 钢琴家双排键；音域可跟键位、61 或 88 键；Web MIDI；键位示意。黑键几何参考 react-piano；可选三角钢琴采样。",
    "minigames": "摸鱼 & 解压：2048、贪吃蛇、Flappy、打地鼠、泡泡纸、Pop-it、升空气泡、键盘敲击音；纯本地 Canvas。",
    "sandspiel": "落沙沙盒：沙子/水/火/植物等元胞自动机，本地 WASM+WebGL。移植自 MaxBittker/sandspiel 并中文化，无登录无广告。",
    "ambient": "环境音库：89 条单轨环境音，分类浏览、搜索、收藏与下载；封面为 Openverse 实景图，音效参考 remvze/moodist。",
    "enspeak": "日常开口：尽量覆盖日常对话——65 架子（寒暄/情绪/邀请/电话等）+ 20+ 场景岛（闲聊、通勤、付钱、点餐…）共 500+ 句，可继续补；进度与录音仅存本机。",
    "animalearn": "幼儿认动物：中英闪卡，点读先中文再英文；玩玩看含看图选名、听名选图。配图 Wikimedia / Openverse（CC）。",
    "insectearn": "幼儿认昆虫：中英闪卡，点读先中文再英文；含看图选名、听名选图。配图 Wikimedia / Openverse（CC）。",
    "plantearn": "幼儿认植物：中英闪卡，点读先中文再英文；含看图选名、听名选图。配图 Wikimedia / Openverse（CC）。",
    "colorearn": "幼儿认颜色：大色块闪卡，点读中英名；含看色选名、听名选色。纯本地色块，无需外网图片。",
    "numearn": "幼儿认数字：大号数字闪卡，点读中英名；含看数选名、听名选数。纯本地显示，无需外网图片。",
    "acupoint": "选经络看分段示意图，点穴位查定位与主治（361 经穴 + 51 奇穴）；史料图折叠备查。",
    "healthread": "养生功法等文章离线阅读：列表搜索、按需加载动图，记住阅读进度。",
    "adb": "网页侧 ADB：设备、文件、应用、性能/进程/Shell/布局、Logcat、输入与任务等。",
    "lanshare": "局域网互传：多机同房间 WebRTC 直传；密码或扫码加入（微信请扫完整链接码）；电脑可选保存目录。需 HTTPS、同 WiFi；无断点续传。",
    "lanboard": "局域网看板：打开即进固定大厅，发文字/图片/视频/任意文件，在线设备立刻看到；文字一键复制。可选统一桥落文字快照；源设备离开后文件仅可预览。",
    "ffbridge": "电脑批量用本机 FFmpeg 桥；手机请直接用视频/GIF 分类里的音频/修剪/动图（网页内处理）。",
    "ytdlp": "本机 yt-dlp 桥：解析/下载视频与播放列表、字幕、封面、直播、Cookies 与 SponsorBlock；含安装教程，文件只保存在电脑。",
    "gitbridge": "今日交码看板 + 说明模板 + Gerrit 视角 + 历史/工作线右键；统一桥 /git。",
    "fileunlock": "找出 Windows 上占用某文件/文件夹的程序，并可一键关闭释放占用（Restart Manager 检测，仅 Windows）。",
    "forcepurge": "多选文件+文件夹一并加入清单：覆写后永久删除（尽量不可恢复）；若被占用则强制结束进程再删。仅 Windows，统一桥 /unlock/purge。",
    "mdm": "Markdown 文档管理：选本机文件夹存储、分类/标签/搜索、实时预览；导入按质量路由（结构化 Pandoc / PDF·图 MinerU），导出经 Pandoc 最高质量参数。专用互转见「文档互转」。",
    "docfmt": "文档格式互转：Word↔PDF、Office↔HTML 等（不局限 Markdown）；结构化走 Pandoc，PDF/扫描件经 MinerU/Docling 中转；另附专用「转 MD / MD 转出」。统一本机桥，不上传公网。",
    "mediafmt": "媒体格式互转入口：视频/音频走本机 FFmpeg 最高质量档；图片导向图片工具（mozjpeg/AVIF）；并链到视频工具、音频处理、修剪、GIF、FFmpeg 桥等专用面板。",
    "about": "站点总览与能力目录；可分享/复制链接给他人，并进入主题设置。",
    "setup": "小白向：如何下载安装 Node.js、ADB、FFmpeg；手机用网页保底、电脑用桥更优。",
    "envkit": "一键安装/升级与统一桥探测：ADB、FFmpeg、yt-dlp、Git、Pandoc、MinerU、Docling、看板均列在 17888。",
    "feedbackhub": "汇集各工具 giscus 评价（站点快照，避免 API 限流）；本页不挂底部评论框。",
    "mathedit": "MathLive 在线数学公式编辑：可视化输入，导出 LaTeX / MathML / AsciiMath。",
    "mdslides": "把 Markdown 做成网页幻灯片（Reveal.js）；用 --- 分页，一键全屏演示。",
    "sitenav": "外链导航：标签筛选 + 搜索吸顶；Everything、Papermorph、江山时序、VoiceStudio、MySpeed、PDFCraft、REA 逆向、Craft Anything、Impeccable、MemPalace 等站外服务；本站已有工具不重复列出。",
    "shapeearn": "幼儿认形状：本地几何闪卡，点读中英名；含看形选名、听名选形。纯本地绘制，无需外网图片。",
    "vehicleearn": "幼儿认交通：中英闪卡，点读先中文再英文；含看图选名、听名选图。配图 Wikimedia / Openverse（CC）。",
    "fruitearn": "幼儿认水果：中英闪卡，点读先中文再英文；含看图选名、听名选图。配图 Wikimedia / Openverse（CC）。",
    "vegearn": "幼儿认蔬菜：中英闪卡，点读先中文再英文；含看图选名、听名选图。配图 Wikimedia / Openverse（CC）。",
    "bodyearn": "幼儿认身体：中英闪卡，点读先中文再英文；含看图选名、听名选图。配图 Wikimedia / Openverse（CC）。",
    "weatherearn": "幼儿认天气：中英闪卡，点读先中文再英文；含看图选名、听名选图。配图 Wikimedia / Openverse（CC）。",
    "jobearn": "幼儿认职业：中英闪卡，点读先中文再英文；含看图选名、听名选图。配图 Wikimedia / Openverse（CC）。",
    "thingearn": "幼儿认用品：中英闪卡，点读先中文再英文；含看图选名、听名选图。配图 Wikimedia / Openverse（CC）。",
    "foodearn": "幼儿认食物：中英闪卡，点读先中文再英文；含看图选名、听名选图。配图 Wikimedia / Openverse（CC）。",
    "sportsearn": "幼儿认运动：中英闪卡，点读先中文再英文；含看图选名、听名选图。配图 Wikimedia / Openverse（CC）。",
    "homeearn": "幼儿认家具：中英闪卡，点读先中文再英文；含看图选名、听名选图。配图 Wikimedia / Openverse（CC）。",
    "interpolator": "Android 动画插值器调参：曲线实时预览超调、A/B 对比、一键生成 Java/Kotlin 代码、JSON 导出导入与预设收藏。",
    "giftest": "生成纯颜色变化的 GIF，体积可调，用于测试黑盒能容纳的最大文件体积；生成后显示实际大小。"
  }
};
})();
