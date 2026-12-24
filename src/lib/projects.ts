import { api, type ApiPath } from './api'
import { workspacePath } from './model'

type Versioned = { id: string; version: number }

export interface Project extends Versioned {
  name: string
  icon: string
  has_icon?: boolean
  description: string
  appids: string[]
  member_ids?: string[]
  creator_id: string
  created_at: string
  updated_at: string
}

export interface ProjectNode extends Versioned {
  parent_id: string
  name: string
  kind: 'dir' | 'text' | 'image'
  updated_at: string
  text?: string
  image_url?: string
  fetch_url?: string
}

export const projectsPath = (tid: string): ApiPath => `${workspacePath(tid)}/projects`
export const nodesPath = (tid: string, pid: string, q?: string): ApiPath =>
  `${projectsPath(tid)}/${pid}/nodes${q ? '?q=' + encodeURIComponent(q) : ''}`

export async function listNodes(tid: string, pid: string, q?: string) {
  return (await api<{ items: ProjectNode[] }>(nodesPath(tid, pid, q))).items
}
export function readNode(tid: string, pid: string, nid: string) {
  return api<ProjectNode>(`${nodesPath(tid, pid)}/${nid}`)
}

export function projectPath(project: Pick<Project, 'name'>, nodes: ProjectNode[], id?: string) {
  const parts = []
  let current = nodes.find(n => n.id === id)
  while (current) {
    parts.unshift(current.name)
    const parent = current.parent_id
    current = nodes.find(n => n.id === parent)
  }
  return [project.name, ...parts].join('/')
}
