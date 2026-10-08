const logger = require('../src/logger')

afterAll(() => {
  logger.close()
})
