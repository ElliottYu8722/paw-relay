/** 只存在這台手機的示範貼文，不會送到公開版。 */
export const DEMO_POSTS = [
  {
    id: "demo-food",
    sample: true as const,
    label: "範例",
    title: "換飼料要慢慢混嗎？",
    body: "家裡的貓打算從乾飼換成濕食，想問一般是混幾天才換完。這是示範貼文，沒有公開。",
    category: "飲食",
    species: "貓",
    nickname: "示範飼主",
    createdAt: "2026-12-01T09:00:00.000Z",
    replies: [
      {
        id: "demo-food-r",
        body: "很多家庭會花一週慢慢增加新飼料的比例。這則也是示範，不能代替看診。",
        nickname: "示範回覆",
        createdAt: "2026-12-01T10:00:00.000Z",
      },
    ],
  },
  {
    id: "demo-care",
    sample: true as const,
    label: "範例",
    title: "出門一天，飲水要怎麼準備？",
    body: "狗狗一個人在家八小時，想確認水碗要放幾個。示範用，不會出現在別人的公開版。",
    category: "照護",
    species: "犬",
    nickname: "示範飼主",
    createdAt: "2026-12-02T09:00:00.000Z",
    replies: [],
  },
];
