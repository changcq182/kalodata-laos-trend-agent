export const PRESETS = {
  laos_safe_product_v0: {
    name: "laos_safe_product_v0",
    fileKey: "laos-safe-v0",
    defaultKeyword: "กระเป๋า",
    filters: [
      {
        name: "Lượt bán",
        regex: /^(Lượt bán|Sales)$/,
        min: 50,
        max: 10000,
        option: null
      },
      {
        name: "Tỉ lệ tăng trưởng doanh thu",
        regex: /^(Tỉ lệ tăng trưởng doanh thu|Revenue Growth Rate)$/,
        min: null,
        max: null,
        option: /^>30%$/,
        fallbackMin: 30
      }
    ]
  },
  laos_safe_product_v1: {
    name: "laos_safe_product_v1",
    fileKey: "laos-safe-v1",
    defaultKeyword: "กระเป๋า",
    filters: [
      {
        name: "Lượt bán",
        regex: /^(Lượt bán|Sales)$/,
        min: 500,
        max: null,
        option: null
      },
      {
        name: "Tỉ lệ tăng trưởng doanh thu",
        regex: /^(Tỉ lệ tăng trưởng doanh thu|Revenue Growth Rate)$/,
        min: null,
        max: null,
        option: /^>0%$/,
        fallbackMin: 0
      },
      {
        name: "Đơn giá bình quân",
        regex: /Đơn giá bình quân|Avg\. Unit Price/,
        min: null,
        max: 300000,
        option: null
      },
      {
        name: "Tỷ lệ chuyển đổi của Nhà sáng tạo",
        regex: /Tỷ lệ chuyển đổi của Nhà sáng tạo|Creator Conversion/,
        min: null,
        max: null,
        option: /45%-75%/
      }
    ]
  }
};
