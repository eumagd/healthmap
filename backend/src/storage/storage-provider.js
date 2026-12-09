export class StorageProvider {
  async put() {
    throw new Error('StorageProvider.put deve ser implementado.')
  }

  async get() {
    throw new Error('StorageProvider.get deve ser implementado.')
  }

  async remove() {
    throw new Error('StorageProvider.remove deve ser implementado.')
  }
}
