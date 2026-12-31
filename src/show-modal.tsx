/**
 * 快捷实现 wx.showModal 结果协议：弹窗 JSX 由调用方传入，这里不内置任何 UI，
 * 只负责挂载/关闭并把 confirm / cancel 转换为 wx.showModal 风格的 success 回调。
 *
 *   showModal(
 *     ({ confirm, cancel }) => <MyDialog onConfirm={confirm} onCancel={cancel} />,
 *     { success: res => {} },
 *   )
 */
import type { ReactNode } from 'react'
import { modal, type ModalHandle } from './modal'

export interface ShowModalActions {
  /** 以确定关闭，content 会作为结果里的 content 回传（如输入内容） */
  confirm: (content?: string) => void
  /** 以取消关闭 */
  cancel: () => void
}

export interface ShowModalResult {
  confirm: boolean
  cancel: boolean
  content?: string
}

export interface ShowModalCallbacks {
  /** 同 wx.showModal 的 success */
  success?: (result: ShowModalResult) => void
}

export type ShowModalRender = (actions: ShowModalActions) => ReactNode

export function showModal(
  input: ShowModalRender | ReactNode,
  callbacks: ShowModalCallbacks = {},
): ModalHandle {
  let hidePortal: (() => void) | null = null
  let settled = false

  const settle = (result: ShowModalResult) => {
    if (settled) return
    settled = true
    hidePortal?.()
    hidePortal = null
    callbacks.success?.(result)
  }

  const actions: ShowModalActions = {
    confirm: content => settle({ confirm: true, cancel: false, content }),
    cancel: () => settle({ confirm: false, cancel: true }),
  }

  const handle = modal.show(typeof input === 'function' ? () => input(actions) : input)
  hidePortal = handle.hide
  if (settled) {
    hidePortal()
    hidePortal = null
  }

  return {
    hide: () => {
      settled = true
      handle.hide()
    },
  }
}
