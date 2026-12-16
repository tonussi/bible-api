// In-process stand-in for the parts of BullMQ that bible-api uses (Queue, Worker,
// QueueEvents). Used when QUEUE_DRIVER=memory, e.g. inside the desktop app, where
// there is no Redis server to talk to.
const { EventEmitter } = require('events')

const channels = new Map()

const channelOf = (name) => {
  if (!channels.has(name)) {
    channels.set(name, { events: new EventEmitter(), processor: null, worker: null, nextId: 1 })
  }
  return channels.get(name)
}

class Queue {
  constructor(name) {
    this.name = name
  }

  async add(jobName, data) {
    const channel = channelOf(this.name)
    const job = { id: String(channel.nextId++), name: jobName, data }

    let settle
    const finished = new Promise((resolve, reject) => (settle = { resolve, reject }))
    finished.catch(() => {})
    job.waitUntilFinished = () => finished

    // Run after the current tick so the HTTP response with the job id goes out first.
    setImmediate(async () => {
      try {
        if (!channel.processor) throw new Error(`No worker for queue "${this.name}"`)
        const result = await channel.processor(job)
        channel.worker?.emit('completed', job, result)
        channel.events.emit('completed', { jobId: job.id, returnvalue: result })
        settle.resolve(result)
      } catch (err) {
        channel.worker?.emit('failed', job, err)
        channel.events.emit('failed', { jobId: job.id, failedReason: err.message })
        settle.reject(err)
      }
    })

    return job
  }
}

class Worker extends EventEmitter {
  constructor(name, processor) {
    super()
    const channel = channelOf(name)
    channel.processor = processor
    channel.worker = this
  }
}

class QueueEvents {
  constructor(name) {
    this.name = name
  }

  on(event, listener) {
    channelOf(this.name).events.on(event, listener)
    return this
  }
}

module.exports = { Queue, Worker, QueueEvents }
