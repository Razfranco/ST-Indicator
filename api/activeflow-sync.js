import { handleActiveflowSync } from '../server/activeflow/handler.js'

export const GET = (req) => handleActiveflowSync(req)
export const POST = (req) => handleActiveflowSync(req)
