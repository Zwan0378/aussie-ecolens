import { mockMedia } from '../data/mockMedia'

const delay = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

export const mockApi = {
  searchByTags: async (tags) => {
    await delay()
    return mockMedia.filter((item) =>
      Object.entries(tags).every(
        ([tag, minCount]) => (item.tags[tag] || 0) >= minCount
      )
    )
  },

  searchBySpecies: async (species) => {
    await delay()
    return mockMedia.filter((item) => species in item.tags)
  },

  searchByThumbnail: async (thumbnailUrl) => {
    await delay()
    const item = mockMedia.find((m) => m.thumbnail === thumbnailUrl)
    return item ? { url: item.url } : null
  },

  searchByImage: async (formData) => {
    await delay(800)
    return mockMedia.slice(0, 3)
  },

  updateTags: async ({ urls, tags, operation = 'set' }) => {
    await delay()
    mockMedia.forEach((item) => {
      if (!urls.includes(item.url)) return
      if (operation === 'set') {
        item.tags = { ...tags }
      } else if (operation === 'add') {
        item.tags = { ...item.tags, ...tags }
      } else if (operation === 'remove') {
        const next = { ...item.tags }
        Object.keys(tags).forEach((k) => delete next[k])
        item.tags = next
      }
    })
    return { success: true, modified: urls.length }
  },

  deleteFiles: async (urls) => {
    await delay()
    urls.forEach((url) => {
      const idx = mockMedia.findIndex((m) => m.url === url)
      if (idx !== -1) mockMedia.splice(idx, 1)
    })
    return { success: true, deleted: urls.length }
  },

  getUploadUrl: async ({ filename }) => {
    await delay()
    return {
      uploadUrl: `https://mock-s3.example.com/${filename}?presigned=fake`,
      key: `uploads/${filename}`,
    }
  },

  getSubscriptions: async () => {
    await delay()
    return { tags: ['koala', 'kangaroo'] }
  },

  updateSubscriptions: async (tags) => {
    await delay()
    return { success: true, tags }
  },

  listRecent: async () => {
    await delay()
    return [...mockMedia]
  },
}