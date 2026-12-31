# react-portal-taro

Taro 4 的全局 Portal 与弹窗工具，支持**微信小程序与 H5**，适合弹窗、底部 sheet、全局浮层、跨组件弹层等场景。

- 只支持 **Taro 4**（`@tarojs/taro` / `@tarojs/runtime` `^4.0.0`）与 **React 18+**。
- **不内置弹窗 UI 和动画**：所有 JSX、遮罩、样式、动画、关闭时机都由使用方提供。
- 提供三种 API：`PortalHost`（全局宿主）、`modal.show`（全自定义弹窗）、`showModal`（wx.showModal 结果协议的快捷封装）。

> 给 AI coding agent 的调用与维护规则见 [AGENTS.md](./AGENTS.md)。

## 安装

```bash
pnpm add react-portal-taro
```

peerDependencies：`@tarojs/taro ^4.0.0`、`@tarojs/runtime ^4.0.0`、`react >=18`、`react-dom >=18`。

## 接入：在 app.tsx 挂 PortalHost

```tsx
// src/app.tsx
import { PortalHost } from 'react-portal-taro'

function App({ children }) {
  return <PortalHost>{children}</PortalHost>
}
```

需要把某个组件放进每个页面时，直接写在 `{children}` 旁边：

```tsx
<PortalHost>
  {children}
  <MyGlobalView />
</PortalHost>
```

> 弹窗内容要通过 `modal.show` / `showModal` / `openPortal` 打开，或写在 `PortalHost` 的 children 里与 `{children}` 并列；写在 App 层其他位置不会显示在页面上。

---

## 一、全自定义弹窗：`modal.show`

把任意 JSX 挂到**调用时所在的页面**，弹窗结构、遮罩、样式、动画、关闭时机全部由调用方决定。

```ts
import { modal } from 'react-portal-taro'

const handle = modal.show(input) // 返回 { hide }
```

`input` 支持两种写法：

```tsx
// 直接传 JSX
const handle = modal.show(<MyDialog />)
handle.hide()

// 传渲染函数拿到 hide
modal.show(({ hide }) => <MyDialog onClose={hide} />)
```

说明：

- 返回的 `{ hide }` 是**立即卸载**；需要退出动画时在组件里自己处理（见下方示例）。
- 每次调用相互独立，可以同时打开多个弹窗，关闭只移除自己。
- 内容绑定调用时所在的页面：页面隐藏时跟随隐藏，页面卸载时自动清理，跳去新页面不会带过去。

### 示例：自定义弹窗

```tsx
import { modal } from 'react-portal-taro'
import { View } from '@tarojs/components'

const handle = modal.show(({ hide }) => (
  <View className='my-mask' onClick={hide}>
    <View className='my-dialog' onClick={event => event.stopPropagation()}>
      <View className='my-title'>提示</View>
      <View className='my-desc'>自定义内容的弹窗</View>
      <View className='my-btn' onClick={hide}>知道了</View>
    </View>
  </View>
))

// 需要时可手动关闭
handle.hide()
```

### 示例：带退出动画

组件先切换到离开样式，动画结束后再调用 `hide`：

```tsx
function MyDialog({ onClose }: { onClose: () => void }) {
  const [closing, setClosing] = useState(false)

  const close = () => {
    if (closing) return
    setClosing(true)
    setTimeout(onClose, 200) // 与 CSS 动画时长一致
  }

  return (
    <View className={closing ? 'my-mask my-mask--leave' : 'my-mask'} onClick={close}>
      <View className='my-dialog' onClick={e => e.stopPropagation()}>
        <View className='my-btn' onClick={close}>关闭</View>
      </View>
    </View>
  )
}

modal.show(({ hide }) => <MyDialog onClose={hide} />)
```

---

## 二、快捷实现 wx.showModal：`showModal`

`showModal` 只提供 **wx.showModal 结果协议**，弹窗 JSX 由调用方传入。

```ts
import { showModal } from 'react-portal-taro'

interface ShowModalActions {
  /** 以确定关闭，content 作为结果里的 content 回传（如输入框内容） */
  confirm: (content?: string) => void
  /** 以取消关闭 */
  cancel: () => void
}

interface ShowModalResult {
  confirm: boolean
  cancel: boolean
  content?: string
}

interface ShowModalCallbacks {
  /** 同 wx.showModal 的 success */
  success?: (result: ShowModalResult) => void
}

type ShowModalRender = (actions: ShowModalActions) => ReactNode

const handle = showModal(
  render: ShowModalRender | ReactNode,
  callbacks?: ShowModalCallbacks,
)
```

行为约定：

- `confirm(value?)` → 关闭弹窗，回调收到 `{ confirm: true, cancel: false, content: value }`。
- `cancel()` → 关闭弹窗，回调收到 `{ confirm: false, cancel: true }`。
- 一次弹窗只结算一次，重复点击不会重复触发回调。
- 返回 `{ hide }`，程序化隐藏立即卸载且不触发 `success`。
- 渲染函数里不能直接调用 hooks；需要状态的 UI 放进传入的组件。

### 示例

```tsx
import { showModal } from 'react-portal-taro'
import { View } from '@tarojs/components'

showModal(
  ({ confirm, cancel }) => (
    <View className='my-mask' onClick={cancel}>
      <View className='my-dialog' onClick={event => event.stopPropagation()}>
        <View className='my-title'>删除确认</View>
        <View className='my-desc'>确定删除这条记录吗？</View>
        <View className='my-btn' onClick={cancel}>取消</View>
        <View className='my-btn' onClick={() => confirm()}>删除</View>
      </View>
    </View>
  ),
  {
    success: result => {
      if (result.confirm) {
        // 已确认
      } else if (result.cancel) {
        // 已取消
      }
    },
  },
)
```

---

## 三、封装成对象参数模式（仿 wx.showModal props）

需要 `showModal({ title, content, ... })` 这种对象参数用法时，在业务/公共层自己包一层即可。把选项传给自己的弹窗组件，把 `confirm` / `cancel` 接到组件回调上，并转发 `success`。

### 1. 自定义弹窗组件

```tsx
// src/components/confirm-dialog.tsx
import { View } from '@tarojs/components'

export interface ConfirmDialogProps {
  title: string
  content: string
  showCancel?: boolean
  cancelText?: string
  cancelColor?: string
  confirmText?: string
  confirmColor?: string
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({
  title,
  content,
  showCancel = true,
  cancelText = '取消',
  cancelColor,
  confirmText = '确定',
  confirmColor,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <View className='my-mask' onClick={onCancel}>
      <View className='my-dialog' onClick={event => event.stopPropagation()}>
        <View className='my-title'>{title}</View>
        <View className='my-desc'>{content}</View>
        {showCancel ? (
          <View className='my-btn' style={cancelColor ? { color: cancelColor } : undefined} onClick={onCancel}>
            {cancelText}
          </View>
        ) : null}
        <View className='my-btn' style={confirmColor ? { color: confirmColor } : undefined} onClick={onConfirm}>
          {confirmText}
        </View>
      </View>
    </View>
  )
}
```

带输入框的版本把输入状态放在组件内部：

```tsx
// src/components/input-dialog.tsx
import { useState } from 'react'
import { Input, View } from '@tarojs/components'

export interface InputDialogProps {
  title: string
  placeholderText?: string
  confirmText?: string
  confirmColor?: string
  onConfirm: (value: string) => void
  onCancel: () => void
}

export function InputDialog({
  title,
  placeholderText,
  confirmText = '确定',
  confirmColor,
  onConfirm,
  onCancel,
}: InputDialogProps) {
  const [value, setValue] = useState('')

  return (
    <View className='my-mask' onClick={onCancel}>
      <View className='my-dialog' onClick={event => event.stopPropagation()}>
        <View className='my-title'>{title}</View>
        <Input
          className='my-input'
          value={value}
          placeholder={placeholderText}
          onInput={event => setValue(event.detail.value)}
        />
        <View className='my-btn' onClick={onCancel}>取消</View>
        <View
          className='my-btn'
          style={confirmColor ? { color: confirmColor } : undefined}
          onClick={() => onConfirm(value)}
        >
          {confirmText}
        </View>
      </View>
    </View>
  )
}
```

### 2. 用 `showModal` 封装对象参数 API

```tsx
// src/components/confirm-modal.ts
import { showModal, type ModalHandle, type ShowModalResult } from 'react-portal-taro'
import { ConfirmDialog } from './confirm-dialog'

export interface ConfirmModalOptions {
  title: string
  content: string
  showCancel?: boolean
  cancelText?: string
  cancelColor?: string
  confirmText?: string
  confirmColor?: string
  success?: (result: ShowModalResult) => void
}

export function showConfirmModal(options: ConfirmModalOptions): ModalHandle {
  const { success, ...dialogProps } = options
  return showModal(
    ({ confirm, cancel }) => (
      <ConfirmDialog
        {...dialogProps}
        onConfirm={() => confirm()}
        onCancel={cancel}
      />
    ),
    { success },
  )
}
```

```tsx
// src/components/input-modal.ts
import { showModal, type ModalHandle, type ShowModalResult } from 'react-portal-taro'
import { InputDialog } from './input-dialog'

export interface InputModalOptions {
  title: string
  placeholderText?: string
  confirmText?: string
  confirmColor?: string
  success?: (result: ShowModalResult) => void
}

export function showInputModal(options: InputModalOptions): ModalHandle {
  const { success, ...dialogProps } = options
  return showModal(
    ({ confirm, cancel }) => (
      <InputDialog
        {...dialogProps}
        onConfirm={value => confirm(value)}
        onCancel={cancel}
      />
    ),
    { success },
  )
}
```

### 3. 业务调用

```tsx
showConfirmModal({
  title: '删除确认',
  content: '确定删除这条记录吗？',
  confirmText: '删除',
  confirmColor: '#e64340',
  success: result => {
    if (result.confirm) {
      // 删除
    }
  },
})

showInputModal({
  title: '输入名称',
  placeholderText: '请输入名称',
  success: result => {
    if (result.confirm) {
      console.log('输入内容：', result.content)
    }
  },
})
```

按需扩展选项即可支持任意 wx.showModal 风格 props，或加自己的字段（如 `content` 传 ReactNode、`maskClosable`、`onClose`）。

---

## 四、底部 Sheet 示例

```tsx
// src/components/bottom-sheet.tsx
import { useState } from 'react'
import { ScrollView, View } from '@tarojs/components'

const SHEET_ANIMATION_MS = 200
const ACTIONS = ['分享给朋友', '复制链接', '收藏', '举报']

export function BottomSheet({ onClose }: { onClose: () => void }) {
  const [closing, setClosing] = useState(false)

  const close = () => {
    if (closing) return
    setClosing(true)
    setTimeout(onClose, SHEET_ANIMATION_MS)
  }

  return (
    <View
      className={closing ? 'sheet-mask sheet-mask--leave' : 'sheet-mask'}
      onClick={close}
      catchMove
    >
      <View
        className={closing ? 'sheet sheet--leave' : 'sheet'}
        onClick={event => event.stopPropagation()}
      >
        <View className='sheet-header'>选择操作</View>
        <ScrollView scrollY className='sheet-body'>
          {ACTIONS.map(action => (
            <View key={action} className='sheet-item' onClick={close}>
              {action}
            </View>
          ))}
        </ScrollView>
        <View className='sheet-btn' onClick={close}>取消</View>
      </View>
    </View>
  )
}
```

```tsx
// 任意组件/回调里打开
import { modal } from 'react-portal-taro'
import { BottomSheet } from '@/components/bottom-sheet'

modal.show(({ hide }) => <BottomSheet onClose={hide} />)
```

```css
.sheet-mask {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 200;
  display: flex;
  align-items: flex-end;
  background: rgba(0, 0, 0, 0.45);
  animation: sheet-mask-in 180ms ease-out;
}
.sheet-mask--leave { animation: sheet-mask-out 180ms ease-in forwards; }

.sheet {
  width: 100%;
  box-sizing: border-box;
  padding: 0 32rpx calc(24rpx + env(safe-area-inset-bottom));
  border-radius: 24rpx 24rpx 0 0;
  background: #fff;
  animation: sheet-in 220ms ease-out;
}
.sheet--leave { animation: sheet-out 200ms ease-in forwards; }

@keyframes sheet-in {
  from { transform: translateY(100%); }
  to { transform: translateY(0); }
}
@keyframes sheet-out {
  from { transform: translateY(0); }
  to { transform: translateY(100%); }
}
@keyframes sheet-mask-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes sheet-mask-out {
  from { opacity: 1; }
  to { opacity: 0; }
}
```

要点：

- `modal.show(jsx)` 的 `hide` 立即卸载，Sheet 的收起动画由组件自己的 `closing` 状态 + `setTimeout` 控制。
- 遮罩加 `catchMove` 避免滑动遮罩带动页面滚动。
- 多个弹窗/Sheet 同时存在时各自独立；层级由追加顺序和自身 `z-index` 决定。

---

## 五、插入全局组件到每个页面

每个页面都需要同一个组件时，写在 `PortalHost` 的 children 里、与 `{children}` 并列即可：

```tsx
<PortalHost>
  {children}
  <MyGlobalView />
</PortalHost>
```

可以并列写多个 JSX。注意：

- 每个已挂载页面各有一份实例（包括页面栈里未激活的页面），随各自页面显示/隐藏/销毁；需要跨页共享状态请放到模块级 store。
- 渲染在 App 层上下文中，可以访问 App 层 Provider，但拿不到页面组件内部自己包的 Provider。
- 定位（`position: fixed`、`z-index` 等）需要自己写样式。
- 仅支持 Taro 4。

---

## 六、低层 Portal API

```ts
import { openPortal, usePortal } from 'react-portal-taro'

// 命令式挂载到当前页面，返回清理函数；页面销毁后自动清理
const dispose = openPortal(<View className='my-toast'>已保存</View>)
dispose()

// 组件内使用：随组件卸载自动移除
function Overlay() {
  usePortal(<View className='my-overlay'>...</View>)
  return null
}
```

---

## 注意事项

- **仅支持 Taro 4 + React 18+**。
- **没有内置 UI / 动画 / 遮罩**：`modal.show` 和 `showModal` 都不提供样式；`showModal` 只提供 `confirm` / `cancel` / `success` 结果协议。
- **内容上下文**：弹窗内容与全局 JSX 渲染在 App 层，能拿到 App 层 Provider，拿不到页面组件内部包的自定义 Context。
- **多实例**：每次 `modal.show` / `showModal` 相互独立、可同时存在；关闭只影响本次 handle。
- **不要用 `<RootPortal>` 替代**：`PortalHost` / portal API 已同时支持小程序与 H5，且支持在组件外直接调用。
- 小程序原生组件（`map`、`video` 等）层级高于普通节点，必要时使用 `cover-view` 或原生组件自身能力。

## 维护与验证

```bash
pnpm install
pnpm run typecheck
pnpm run build
```

- 改动 TS/TSX 后对改动文件执行 ESLint。
- 仓库没有自动化测试；涉及 portal / modal 行为变更时在接入本包的 Taro 项目中手动验证打开、关闭、多弹窗并存和页面切换场景。
