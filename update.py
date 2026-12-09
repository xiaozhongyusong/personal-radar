
import os
import json
import urllib.request
from datetime import datetime, timedelta, timezone

KEY = os.environ["DEEPSEEK_API_KEY"]
URL = "https://api.deepseek.com/v1/tools/search"

now = datetime.now(timezone(timedelta(hours=8)))
since = (now - timedelta(days=7)).strftime("%Y-%m-%d")

queries = [
    "安徽大学 新闻传播学院 通知 活动 site:ahu.edu.cn",
    "安徽大学 经济学院 通知 活动 site:ahu.edu.cn",
    "安徽大学 商学院 通知 活动 site:ahu.edu.cn",
    "安徽大学 计算机科学与技术学院 通知 site:ahu.edu.cn",
    "安徽大学 校园通知 讲座 竞赛 site:ahu.edu.cn",
    "合肥 免费领取 福利 优惠 活动 大学生",
    "合肥 科技展 开放日 人工智能 开发者活动",
    "中国 金融 财经 A股 重要新闻",
    "计算机考研 408 招生 最新通知",
    "合肥 上海 大学生 实习 校园招聘"
]

categories = []

for query in queries:
    body = {
        "query": query + " after:" + since,
        "count": 8
    }

    request = urllib.request.Request(
        URL,
        data=json.dumps(body).encode("utf-8"),
        headers={
            "Authorization": "Bearer " + KEY,
            "Content-Type": "application/json"
        },
        method="POST"
    )

    with urllib.request.urlopen(request, timeout=60) as response:
        results = json.load(response)["results"]

    items = []
    seen = set()

    for item in results:
        link = item.get("url", "")
        if not link or link in seen:
            continue

        seen.add(link)

        items.append({
            "title": item.get("title", ""),
            "summary": item.get("snippet", ""),
            "url": link,
            "date": item.get("date")
        })

    categories.append(items)
    print(query, len(items))

data = {
    "updated": now.strftime("%Y-%m-%d %H:%M"),
    "categories": categories
}

with open("news.json", "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

print("Update completed")
