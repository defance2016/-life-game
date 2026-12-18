# 第三方套件與授權聲明（Third-Party Notices）

本專案為純前端、無建置流程的網頁應用。除本專案自有程式碼外，僅包含下列第三方元件。

## Chart.js

- 檔案：`vendor/chart.umd.min.js`
- 版本：4.4.7
- 專案網址：<https://www.chartjs.org/>
- 授權：MIT License
- 版權：Copyright (c) 2024 Chart.js Contributors

完整授權原文：

```
MIT License

Copyright (c) 2024 Chart.js Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

> `life-game.html` 在本地檔案載入失敗時，會改從 jsDelivr CDN 載入同一版本
> （`https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js`），授權條件相同。

## 其他

- **PWA 圖示**（`images/icons/*.png`）：由 `scripts/gen-icons.py` 以純幾何自行繪製，屬本專案原創。
- **Emoji**：介面使用的表情符號為作業系統內建字型呈現，非本專案打包的圖檔。
- **四象限概念**：靈感來自 Dan Koe 的 HUMAN 3.0，屬方法論／概念的參考引用；本專案程式碼與文案為獨立實作，與其無隸屬關係。
