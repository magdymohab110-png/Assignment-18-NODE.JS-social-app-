import mongoose, { models, Types } from "mongoose";

export interface IMessage{
    content : string,
    createdBy : Types.ObjectId
}

export interface IChat{
    // ovo
    message : IMessage[],
    participants : Types.ObjectId[],
    createdBy : Types.ObjectId,

    //ovm
    group? : string,
    groupImage? : string,
    roomId? : string

}

const messageSchema = new mongoose.Schema<IMessage>({
    content : {type : String , required : true},
    createdBy : {type : Types.ObjectId , ref : "User" , required : true }
})

const chatSchema = new mongoose.Schema<IChat>({
    message : [{type : messageSchema}],
    createdBy : {type : Types.ObjectId , ref : "User" , required : true },
    participants : [{type : Types.ObjectId , ref : "User" , required : true }],
    group : String,
    groupImage : String,
    roomId : String
    
} , {
    timestamps : true,
    strict : true,
    strictQuery : true
})

export const chatModel = mongoose.models.Chat || mongoose.model<IChat>("Chat" , chatSchema);