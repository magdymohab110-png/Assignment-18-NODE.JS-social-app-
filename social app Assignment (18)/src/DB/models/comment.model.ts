import mongoose, { Types } from "mongoose";
import { S3Service } from "../../common/service/s3.service.js";
import { onModelEnum } from "../../common/enum/comment.enum.js";


export interface IComment{
    content : string,
    createdBy : Types.ObjectId,
    refId : Types.ObjectId,
    onModel : onModelEnum,
    folderId : string,
    attachments : string[],
    tags?: Types.ObjectId[],
    likes? : Types.ObjectId[],
    isDeleted? : boolean,
    deletedAt? : Date,
    deletedBy? : Types.ObjectId
}

const commentSchema = new mongoose.Schema<IComment>({
    content : {type : String , trim : true , minLength : 1 , required : function(){return !this.attachments?.length}},
    createdBy : {type : Types.ObjectId , ref : "User" , required : true},
    refId : {type : Types.ObjectId , refPath : "onModel" , required : true},
    onModel : {type : String , enum : Object.values(onModelEnum) , required : true},
    folderId : {type : String , trim : true , required : true},
    attachments : [{type : String}],
    tags : [{type : Types.ObjectId , ref : "User"}],
    likes : [{type : Types.ObjectId , ref : "User"}],
    isDeleted : Boolean,
    deletedAt : Date,
    deletedBy : {type : Types.ObjectId , ref : "User"}

} , {
    strict : true,
    strictQuery : true,
    timestamps : true,
    toJSON : {virtuals : true},
    toObject : {virtuals : true}
})


commentSchema.virtual("replies" , {
    ref : "Comment",
    localField : "_id",
    foreignField : "refId",
    match : {onModel : onModelEnum.Comment}
})

commentSchema.pre(["find" , "findOne" , "findOneAndUpdate" , "countDocuments"],function(){
    const {paranoid , ...rest} = this.getQuery()
    if(paranoid == true) this.setQuery({...rest})
    else this.setQuery({...rest , isDeleted : {$exists : false}})
})


export const commentModel = mongoose.models.Comment || mongoose.model<IComment>("Comment" , commentSchema)