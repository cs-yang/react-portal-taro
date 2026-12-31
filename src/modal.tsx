/**
 * 全自定义弹窗入口：modal.show(...) 把 JSX 挂到调用时所在页面的根节点，
 * 弹窗结构、遮罩、样式、动画和关闭时机全部由调用方决定。
 *
 * 需要在外部直接打开弹窗时传渲染函数拿到 hide：
 *   modal.show(({ hide }) => <MyModal onClose={hide} />)
 * 按 wx.showModal 结果协议快速实现时见 `./show-modal` 的 showModal（JSX 同样由调用方传入）。
 */
import type { ReactNode } from 'react'
import { openPortal } from './portal'

export interface ModalRenderApi {
  hide: () => void
}

export interface ModalHandle {
  hide: () => void
}

export type ModalRender = (api: ModalRenderApi) => ReactNode

export type ModalInput = ReactNode | ModalRender

export const modal = {
  show(input: ModalInput): ModalHandle {
    let dispose: (() => void) | null = null
    const hide = () => {
      dispose?.()
      dispose = null
    }
    const node = typeof input === 'function' ? input({ hide }) : input
    if (node != null && typeof node !== 'boolean') dispose = openPortal(node)
    return { hide }
  },
}
