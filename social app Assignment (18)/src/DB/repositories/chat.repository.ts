import { Model } from "mongoose";
import { DBRepository } from "./db.repository.js";
import { chatModel, IChat } from "../models/chat.model.js";

class ChatRepository extends DBRepository<IChat>{

    constructor (public readonly _model : Model<IChat> = chatModel){
        super(_model)
    }
}

export default new ChatRepository();