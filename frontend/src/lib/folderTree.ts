import type { DocumentItem } from '../types'
import { folderCrumbs } from './utils'

export interface FolderNode {
  name: string
  path: string
  folders: FolderNode[]
  files: DocumentItem[]
}

export function buildFolderTree(documents: DocumentItem[]): FolderNode {
  const root: FolderNode = { name: '', path: '', folders: [], files: [] }

  for (const document of documents) {
    const parts = folderCrumbs(document.folder)
    let node = root
    let path = ''
    for (const part of parts) {
      path = path ? `${path}/${part}` : part
      let child = node.folders.find((folder) => folder.name === part)
      if (!child) {
        child = { name: part, path, folders: [], files: [] }
        node.folders.push(child)
      }
      node = child
    }
    node.files.push(document)
  }

  sortNode(root)
  return root
}

export function findFolder(root: FolderNode, path: string): FolderNode | null {
  if (path.length === 0) {
    return root
  }
  let node = root
  for (const part of folderCrumbs(path)) {
    const next = node.folders.find((folder) => folder.name === part)
    if (!next) {
      return null
    }
    node = next
  }
  return node
}

export function countFiles(node: FolderNode): number {
  return node.files.length + node.folders.reduce((total, folder) => total + countFiles(folder), 0)
}

function sortNode(node: FolderNode) {
  node.folders.sort((a, b) => a.name.localeCompare(b.name, 'de'))
  node.files.sort((a, b) => a.name.localeCompare(b.name, 'de'))
  for (const folder of node.folders) {
    sortNode(folder)
  }
}
