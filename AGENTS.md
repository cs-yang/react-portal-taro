# react-portal-taro — Agent 使用约定

面向 AI coding agent 的调用与维护规则。本包是 **Taro 4 的全局 Portal / 弹窗工具**，只支持 Taro 4 + React 18+，同时兼容微信小程序与 H5；不内置任何弹窗 UI。

## 硬规则（必须遵守）

1. **只支持 Taro 4 + React 18+**：依赖 `react-dom` → `@tarojs/react` 的构建期 alias、`@tarojs/runtime` 的 `document`、页面 `$taroPath` 与 `tid` 行为（已验证 4.3.3）。不要加 Taro 3 兼容分支或 `if (TARO_ENV === 'h5')` 端侧分支。
2. **不内置弹窗 UI**：`modal.show` 只负责把调用方传入的 JSX 挂到当前页面根节点；`showModal` 只负责 `confirm` / `cancel` / `success` 的结果协议。本包源码不要 import `@tarojs/components`，不要新增 `title` / `content` / 按钮 / 输入框 / 遮罩等选项式 UI 或 CSS。
3. **入口只导出公开 API**：`PortalHost`、`openPortal`、`usePortal`、`modal.show`、`showModal` 及其类型。通过 `src/index.ts` 统一导出；不要把内部 `PortalStore`、`PortalOutlet`、`GlobalOutlet` 暴露出去。
4. **不放回 `useModal` 之类的 hook 弹窗模式**：弹窗只保留外部 `modal.show` / `showModal`（以及低层 `openPortal` / `usePortal`）。
5. **页面内容靠 `createPortal` 插入**：`modal.show` / `openPortal` 调用时用 `Taro.getCurrentInstance().router.$taroPath`（或 `page.$taroPath`）记下当前页面；`PortalOutlet` 通过 `@tarojs/runtime` 的 `document.getElementById(pageKey)` 找到该页根元素（小程序 `<root id=$taroPath>`、H5 `.taro_page`），再用 `react-dom` 的 `createPortal` 挂载。不要改用原生 `<RootPortal>`（只能挂在页面树内，App 层无渲染出口，H5 也未支持）。
6. **PortalHost 的 children 分类规则**：Taro 页面元素带有内部 `tid`（即 `$taroPath`）属性，识别为页面正常渲染；页面旁边的其他 JSX 识别为全局插槽，对每个已挂载页面根节点分别 portal。需要递归处理 `Fragment` 与数组；页面根节点在首次 commit 后才出现在 Taro DOM，必须保留 `GlobalOutlet` 的 effect 补查逻辑。
7. **showModal 必须由调用方提供 JSX**：`showModal(renderOrNode, callbacks)` 不生成 UI；`confirm(content?)` 结算 `{ confirm: true, cancel: false, content }`，`cancel()` 结算 `{ confirm: false, cancel: true }`；一次弹窗只结算一次；结算后只调用 `success`；返回的 `{ hide }` 立即卸载且不触发回调。
8. **对象参数模式（如 `showConfirmModal(options)`）属于业务层封装**：只能写在示例工程或使用方业务里，不要塞回本包。改写 README 示例时同步保持「三、封装成对象参数模式」「四、底部 Sheet」「五、插入全局组件到每个页面」可用。
9. **`modal.show` 全自定义，`hide` 立即卸载**：弹窗退出动画由调用方组件管理（先切 `closing` 播放动画，结束再调用 `hide`）。不要在包内加内置动画时长或默认样式。
10. **样式留在使用方**：本包不提供 CSS 文件；`.modal-*`、`.sheet-*` 等样式属于示例工程（`src/app.css`），不要复制进包。

## API 契约

```ts
// PortalHost
function PortalHost(props: { children?: ReactNode }): JSX.Element
// children 里 Taro 页面元素照常渲染；其余 JSX 分别 portal 到每个已挂载页面根节点

// 低层
function openPortal(node: ReactNode): () => void // 挂到当前页面根节点，返回清理函数
function usePortal(node: ReactNode): void        // 组件内声明式，卸载自动移除

// 全自定义弹窗
const modal = {
  show(input: ReactNode | ((api: { hide: () => void }) => ReactNode)): { hide: () => void },
}

// wx.showModal 结果协议快捷封装（JSX 仍由调用方提供）
function showModal(
  input: ((actions: { confirm: (content?: string) => void; cancel: () => void }) => ReactNode) | ReactNode,
  callbacks?: {
    success?: (result: { confirm: boolean; cancel: boolean; content?: string }) => void
  },
): { hide: () => void }
```

## 最小正确用法

`src/app.tsx`：

```tsx
import { PortalHost } from 'react-portal-taro'

function App({ children }) {
  return (
    <PortalHost>
      {children}
      <MyGlobalView /> {/* 可选：插入到每个页面 */}
    </PortalHost>
  )
}
```

全自定义弹窗 / Sheet：

```tsx
import { modal } from 'react-portal-taro'

modal.show(({ hide }) => <BottomSheet onClose={hide} />)
```

`showModal` 协议：

```tsx
import { showModal } from 'react-portal-taro'

showModal(
  ({ confirm, cancel }) => <MyConfirmDialog onConfirm={confirm} onCancel={cancel} />,
  { success: result => console.log(result.confirm, result.cancel, result.content) },
)
```

## 常见错误

| 不要这样写 | 原因 | 正确写法 |
|---|---|---|
| 在 `showModal` 里内置标题/按钮/样式 | 违背全自定义原则，调用方无法替换 UI | 由调用方传入 JSX 或对象模式封装自己的 UI 组件 |
| 在 `PortalHost` 外/App 层直接渲染弹窗 JSX | 小程序 App 层没有页面渲染上下文，H5 不属于 `.taro_page` | 用 `modal.show` / `openPortal`，或写在 `PortalHost` 的 children 里与 `{children}` 并列 |
| `modal.show({ title, content })` | `modal.show` 不接受选项对象 | 改用 `showModal` 或调用方自己封装对象模式 |
| 使用 `<RootPortal>` / 加 `TARO_ENV` 分支 | App 层无视图出口；H5 `RootPortal` 未支持；两端已由 alias 与 `@tarojs/runtime` `document` 统一 | 继续使用 `createPortal` + `document.getElementById(pageKey)` |
| 在 `showModal` 渲染函数里直接调用 hooks | 渲染函数只是普通函数，不是 React 组件 | 把状态/输入框放进传入的 JSX 组件 |
| 弹窗内容依赖页面内层自定义 Context | portal 内容渲染在 App 层上下文 | 把需要的数据通过 props/参数传入组件 |
| 修改 `react-router-taro` 的编译期插件去注入 portal | 两包职责分离，且已确认不采用编译注入 | 需要每个页面都有组件用 `PortalHost` children 同级 JSX |

## 验证

- 修改本包后执行：`pnpm run typecheck`、`pnpm run build`（在本仓库根目录）。
- 对改动文件执行 ESLint。
- 涉及行为改动时在接入本包的 Taro 工程中用 H5 或微信开发者工具手动验证：打开/关闭弹窗、`showModal` 的 `confirm`/`cancel`/`content`、多弹窗并存、页面切走后的清理、全局 JSX 是否进入当前页。
- 仓库没有自动化测试（`npm test` 是占位命令），不要声称测试通过。
- 代码风格：注释解释业务意图/异常约束，避免模板化命名；不要顺手格式化和重构无关代码；非必要不新增抽象。

## 参考

- `./README.md` — 完整接入、`modal.show` / `showModal` / 对象模式封装 / Sheet / 全局页面组件示例
