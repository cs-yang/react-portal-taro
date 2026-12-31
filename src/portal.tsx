/**
 * 全局 Portal 宿主：`<PortalHost>` 挂在 app.tsx 里，只负责收集内容并按所属页面分发；
 * 页面里用 `usePortal(node)`、组件外用 `openPortal(node)` 把节点挂到「当前页面」的根节点上，
 * 而不是紧跟在调用它的组件旁边，适合弹层、浮层这类需要跳出局部容器裁剪的场景。
 *
 * 为什么不是直接渲染在 app 层：小程序每个页面的 wxml 只渲染自己的 `<root>` 子树，
 * App 层渲染的节点没有页面上下文，不会显示。所以这里用 Taro 的 createPortal 把内容
 * 投进对应页面的根元素（小程序是 `<root>`，H5 是 `.taro_page`）。
 */
import {
  Children,
  Fragment,
  isValidElement,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import Taro from '@tarojs/taro'
import { document as taroDocument } from '@tarojs/runtime'

interface PortalEntry {
  id: number
  /** 所属页面的 $taroPath，用于定位该页面的根元素 */
  pageKey: string
  node: ReactNode
}

class PortalStore {
  private entries: PortalEntry[] = []
  private listeners = new Set<() => void>()

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getEntries = () => this.entries

  upsert(id: number, pageKey: string, node: ReactNode): void {
    const index = this.entries.findIndex(entry => entry.id === id)
    if (index === -1) {
      this.entries = [...this.entries, { id, pageKey, node }]
    } else {
      const current = this.entries[index]
      if (current.pageKey === pageKey && current.node === node) return
      const next = this.entries.slice()
      next[index] = { id, pageKey, node }
      this.entries = next
    }
    this.emit()
  }

  remove(id: number): void {
    const next = this.entries.filter(entry => entry.id !== id)
    if (next.length === this.entries.length) return
    this.entries = next
    this.emit()
  }

  private emit(): void {
    for (const listener of this.listeners) listener()
  }
}

const portalStore = new PortalStore()

type PortalContainer = Parameters<typeof createPortal>[1]

/** 页面根元素：小程序是根 `<root id=$taroPath>`，H5 是 `.taro_page` */
function resolvePageRoot(pageKey: string): PortalContainer | null {
  const root = taroDocument.getElementById(pageKey)
  return (root as unknown as PortalContainer | null) ?? null
}

/** 当前页面实例标识；H5 的 getCurrentPages 每次返回浅拷贝，这里用 Taro 提供的 $taroPath */
function currentPageKey(): string | null {
  const instance = Taro.getCurrentInstance()
  // PageInstance 的类型声明里没有 $taroPath，运行时由 Taro 挂在页面实例上
  const page = instance.page as { $taroPath?: string } | null
  return instance.router?.$taroPath ?? page?.$taroPath ?? null
}

let nextPortalId = 1

export interface PortalHostProps {
  children?: ReactNode
}

/** Taro 传给 App 的页面元素带内部属性 tid=$taroPath，据此把页面和旁边的全局 JSX 区分开 */
function getPageKey(node: ReactNode): string | null {
  if (!isValidElement<{ tid?: unknown }>(node)) return null
  return typeof node.props.tid === 'string' ? node.props.tid : null
}

interface GlobalOutletProps {
  pageKeys: string[]
  nodes: ReactNode[]
}

/** 把写在 PortalHost 里、页面 children 旁边的 JSX 分别挂到每个已挂载页面根节点 */
function GlobalOutlet({ pageKeys, nodes }: GlobalOutletProps) {
  const [, setTick] = useState(0)
  const containers = pageKeys.map(key => ({ key, container: resolvePageRoot(key) }))

  useEffect(() => {
    // 首次渲染时页面 root 还没进入 Taro DOM，commit 后补查一次触发重渲染
    const resolvedNew = containers.some(
      item => item.container === null && resolvePageRoot(item.key) !== null,
    )
    if (resolvedNew) setTick(value => value + 1)
  }, [containers])

  const content =
    nodes.length === 1
      ? nodes[0]
      : nodes.map((node, index) => <Fragment key={index}>{node}</Fragment>)

  return (
    <>
      {containers.map(({ key, container }) =>
        container ? (
          <Fragment key={key}>{createPortal(content, container)}</Fragment>
        ) : null,
      )}
    </>
  )
}

/** 递归拆 children：页面元素留下，Fragment 拆开，其余作为全局 JSX */
function collectChildren(children: ReactNode, pages: ReactNode[], globals: ReactNode[]): void {
  Children.forEach(children, child => {
    if (getPageKey(child) !== null) {
      pages.push(child)
      return
    }
    if (isValidElement(child) && child.type === Fragment) {
      collectChildren((child.props as { children?: ReactNode }).children, pages, globals)
      return
    }
    globals.push(child)
  })
}

/**
 * 全局 Portal 宿主：放在 app.tsx 里包住页面 children。
 * children 里识别为页面的元素正常渲染；页面旁边的其他 JSX 会分别挂到每个页面根节点。
 * 用法：
 *   <PortalHost>{children}<MyGlobalView /></PortalHost>
 */
export function PortalHost({ children }: PortalHostProps) {
  const pages: ReactNode[] = []
  const globals: ReactNode[] = []
  collectChildren(children, pages, globals)
  const pageKeys = pages.map(getPageKey).filter((key): key is string => key !== null)

  return (
    <>
      {pages}
      {globals.length > 0 ? <GlobalOutlet pageKeys={pageKeys} nodes={globals} /> : null}
      <PortalOutlet store={portalStore} />
    </>
  )
}

function PortalOutlet({ store }: { store: PortalStore }) {
  const entries = useSyncExternalStore(store.subscribe, store.getEntries, store.getEntries)

  // 页面已销毁时清掉残留条目（组件外 openPortal 没有组件卸载时机）
  useEffect(() => {
    for (const entry of entries) {
      if (!resolvePageRoot(entry.pageKey)) store.remove(entry.id)
    }
  }, [entries, store])

  if (entries.length === 0) return null
  return (
    <>
      {entries.map(entry => {
        const container = resolvePageRoot(entry.pageKey)
        if (!container) return null
        return <Fragment key={entry.id}>{createPortal(entry.node, container)}</Fragment>
      })}
    </>
  )
}

/** 命令式把节点挂到当前页面根节点，返回清理函数；用于组件外（如请求回调）直接挂载内容 */
export function openPortal(node: ReactNode): () => void {
  const pageKey = currentPageKey()
  if (!pageKey) return () => {}
  const id = nextPortalId++
  portalStore.upsert(id, pageKey, node)
  return () => portalStore.remove(id)
}

/**
 * 把节点挂到当前页面的根节点，传 null / false 表示不挂载；
 * 随调用组件卸载自动移除。
 *
 * 首次挂载时记下所属页面，之后页面栈切换不会把内容错挂到别的页面。
 */
export function usePortal(node: ReactNode): void {
  const idRef = useRef<number | null>(null)
  const pageKeyRef = useRef<string | null>(null)
  if (idRef.current === null) idRef.current = nextPortalId++

  useEffect(() => {
    if (pageKeyRef.current === null) pageKeyRef.current = currentPageKey()
    const pageKey = pageKeyRef.current
    if (!pageKey) return
    if (node == null || typeof node === 'boolean') {
      portalStore.remove(idRef.current!)
      return
    }
    portalStore.upsert(idRef.current!, pageKey, node)
  }, [node])

  useEffect(() => {
    return () => portalStore.remove(idRef.current!)
  }, [])
}
