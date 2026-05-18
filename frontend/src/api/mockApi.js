
import { mockMedia } from '../data/mockMedia'

const delay = () => Promise.resolve()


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
    return mockMedia.filter((item) => 'koala' in item.tags)
  },

  updateTags: async ({ urls, tags, operation }) => {
    await delay()
    console.log('[mock] updateTags:', { urls, tags, operation })
    return { success: true, modified: urls.length }
  },

  deleteFiles: async (urls) => {
    await delay()
    console.log('[mock] deleteFiles:', urls)
    return { success: true, deleted: urls.length }
  },

 
  getUploadUrl: async ({ filename, checksum }) => {
    await delay()
    console.log('[mock] getUploadUrl for:', filename)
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
    console.log('[mock] updateSubscriptions:', tags)
    return { success: true, tags }
  },

  listRecent: async () => {
    await delay()
    return mockMedia
  },
}