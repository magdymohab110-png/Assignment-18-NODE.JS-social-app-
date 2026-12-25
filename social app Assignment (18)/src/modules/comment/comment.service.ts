import { HydratedDocument, Types } from "mongoose";
import { AllowCommentEnum } from "../../common/enum/post.enum.js";
import { AppError } from "../../common/utils/globalErrorHandling.js";
import { postAvailability } from "../../common/utils/post.availability.js";
import successResponse from "../../common/utils/success.response.js";
import commentRepository from "../../DB/repositories/comment.repository.js";
import PostRespository from "../../DB/repositories/post.respository.js";
import UserRepository from "../../DB/repositories/user.repository.js";
import { S3Service } from './../../common/service/s3.service';
import RedisService from "../../common/service/redis.service.js"
import { randomUUID } from "node:crypto";
import notificationService from "../../common/service/notification.service.js";
import { NextFunction, Request, Response } from "express";
import { IComment } from "../../DB/models/comment.model.js";
import { notifyUser } from "../../common/utils/notify.js";
import { NotificationFromEnum, NotificationTypeEnum } from "../../common/enum/notification.enum.js";
import notificationRepository from "../../DB/repositories/notification.repository.js";
import { IPost } from "../../DB/models/post.model.js";
import { onModelEnum } from "../../common/enum/comment.enum.js";



class CommentServices{
    private readonly _userRepo = UserRepository;
    private readonly _postRepo = PostRespository;
    private readonly _commentRepo = commentRepository;
    private readonly s3Service = new S3Service();
        private readonly _notificaitonRepo = notificationRepository;
    

    constructor(){}
   // ============================================ create comment and replay comment ===============================================

        createComment = successResponse(async(req : Request , res : Response , next : NextFunction)=>{

            const {onModel, content, tags} = req.body;
            const {postId,commentId} = req.params as {postId : string , commentId? : string};

            let doc : HydratedDocument<IComment | IPost> | null = null
           if(onModel === onModelEnum.Comment && commentId){
            const commentExist = await this._commentRepo.findOne({
                filter : {_id : new Types.ObjectId(commentId),
                    refId : new Types.ObjectId(postId)
                },

                options : {
                    populate : [{path : "refId",
                        match : {
                            _id : postId,
                            $or : [...postAvailability(req)],
                            allowComment : AllowCommentEnum.allow
                        }
                    }]
                }
            })

            if(!commentExist?.refId) throw new AppError("comment not exist or invalid post id" , 400);
            doc = commentExist
           } else if(onModel === onModelEnum.Post && !commentId){
            const post = await this._postRepo.findOne({
                filter : {_id : postId , $or : [...postAvailability(req)] ,allowComment : AllowCommentEnum.allow}
            })
        if(!post) throw new AppError("post not exist or y cant comment on this post" , 400);
        doc = post; 

           }else{
            throw new AppError("invalid onModel or commentId", 400);
           }

            let fcmTokens : string[] = []; // to send notifications through Firebase
            let mentions : Types.ObjectId[] = [];
        
            if(tags?.length){
                const users = await this._userRepo.find({
                    filter : {
                        _id : {$in : tags}
                    }
                })

                if(users.length !== tags.length){
                    throw new AppError("some id tages not exists" , 400);
                }

            for (const user of users) {
                if(req.user._id.toString() == user._id.toString()) throw new AppError("you can not tag yourself" , 400);

                const tokens = await RedisService.getFCMs(user._id);
                fcmTokens.push(...tokens);
                mentions.push(user._id); 
            }
            }


            const folderId = randomUUID();

            let urls : string[] = [];

        

            if(req.files?.length){
                urls = await this.s3Service.uploadFiles({
                    path : `users/${req.user._id}/posts/${doc?.folderId}/comments/${folderId}`,
                    files : req.files as Express.Multer.File[] 
                
                }) as string[]
            }

            
            const comment = await this._commentRepo.create({
                content,
                folderId,
                createdBy : req.user._id,
                refId : doc?._id,
                onModel,
                attachments : urls,
                tags : mentions
            } as Partial<IComment>)

            if(!comment){
            await this.s3Service.deleteUploadFiles(urls);
            throw new AppError("fail to create comment" , 400);    
        }


            if(tags?.length){
            const taggedUsers = await this._userRepo.find({
                filter : {_id : {$in : tags}}
            })

            for (const user of taggedUsers) {
                    await notifyUser({
            recipient : user._id,
            sender : req.user._id ,
            senderName : req.user.fName ,
            type : NotificationTypeEnum.tag,
            targetId : comment._id,
            fromModel : NotificationFromEnum.comment,
            message : "tagged you in a comment"
        })  }

            }




        return {
            data : comment,
            statusCode : 201,
            message : "commnet created successfully"
        }
        })

    // ======================================= update comment ==============================================
       updateComment = successResponse(async(req : Request , res : Response , next : NextFunction)=>{
        const { content , tags ,removeTags , removeFiles} = req.body;
        const {commentId} = req.params;

        const comment = await this._commentRepo.findOne({
            filter :{ _id : commentId ,
                createdBy : req.user._id
            },
            options :{
                populate : [{path : "refId"}]
            }
        })

        if(!comment){
        throw new AppError("comment not found" , 400);    
    }

    if(removeFiles?.length){
        const validFiles = removeFiles.filter((file : string)=>{
            return !comment?.attachments?.includes(file);
        })

        if(validFiles.length) throw new AppError("some of files y want delete not exist" , 400);
        await this.s3Service.deleteUploadFiles(removeFiles);

        comment.attachments = comment.attachments.filter((key : string)=>{
            return !removeFiles.includes(key);
        })
    }

    const updatedTags = new Set(comment.tags?.map(id => id.toString()));
    removeTags?.forEach((element : string)=>{
        updatedTags.delete(element);
    })



        if(tags?.length){
            const users = await this._userRepo.find({
                filter : {_id : {$in : tags}}
            });

            if(users.length !== tags.length) throw new AppError("some of tags id not exist" , 400);
            for (const user of users) {
                if(req.user._id.toString() == user._id.toString()) throw new AppError("you cant tag yourself" , 400);
            
                updatedTags.add(user._id.toString());
            }
        }

        comment.tags = [...updatedTags].map((id)=> Types.ObjectId.createFromHexString(id));

        if(req?.files?.length){
           let urls = await this.s3Service.uploadFiles({
            path : `users/${req.user._id}/posts/${(comment.refId as any).folderId}/comments/${comment.folderId}`,
            files : req.files as Express.Multer.File[]
            }) as string[];
            comment.attachments.push(...urls);
        }

       
        if(content !== undefined) comment.content = content;

         if(tags?.length){
           const taggedUsers = await this._userRepo.find({
            filter : {_id : {$in : tags}}
           })

        for (const user of taggedUsers) {
                 await notifyUser({
        recipient : user._id,
        sender : req.user._id ,
        senderName : req.user.fName ,
        type : NotificationTypeEnum.tag,
        targetId : comment._id,
        fromModel : NotificationFromEnum.comment,
        message : "tagged you in a comment"
    })  }

         }
        
        await comment.save();

       return {
        data : comment,
        message : "comment updated successfully"
    }
    })

    // ======================================= get all comments ==============================================
    getAllComments = successResponse(async(req : Request , res : Response , next : NextFunction)=>{
        let {page = 1  , limit = 3} = req.query as {page : string , limit : string};

        const {data , meta} = await this._commentRepo.paginate({
            page,
            limit,
        })
        
    return {
        data,
        meta} 
    })

    // ======================================= like comment ==============================================
    likeComment = successResponse(async(req : Request , res : Response , next : NextFunction)=>{
        const {commentId} = req.params;

        const commentExist = await this._commentRepo.findOne({
            filter : {_id : commentId}
        })

        if(!commentExist) throw new AppError("comment not found" , 404);

        const post = await this._postRepo.findOne({
    filter: { 
        _id: commentExist.refId, $or: postAvailability(req) 
    }});
    if (!post) throw new AppError("comment not found", 404);
      
       const isLike = commentExist.likes?.some((id)=>id.toString() === req.user._id.toString());
        
        const updateQuery = isLike ? {$pull : {likes : req.user._id}} : {$addToSet : {likes : req.user._id}};

        const comment = await this._commentRepo.findOneAndUpdate({
            filter : {_id : commentId},
            update : updateQuery
        })

           if(!isLike){
             await notifyUser({
                recipient : commentExist.createdBy,
                sender : req.user._id ,
                senderName : req.user.fName ,
                type : NotificationTypeEnum.like,
                targetId : commentExist._id,
                fromModel : NotificationFromEnum.comment,
                message : "liked on your comment"
            })
           }
        

           return {
        data : comment,
        message : isLike ? "dislike" : "like"
    }
    })

        // ======================================= get specific comment ==============================================
    getSpecificComment = successResponse(async(req : Request , res : Response , next : NextFunction)=>{
        const {commentId} = req.params;

        const comment = await this._commentRepo.findOne({
            filter : {_id : commentId},
            options : {populate :[{path : "replies"}]}
        })

        if(!comment) throw new AppError("comment not found" , 404);

        const post = await this._postRepo.findOne({
    filter: { 
        _id: comment.refId, $or: postAvailability(req) 
    }});
    if (!post) throw new AppError("comment not found", 404);
              

    return {
        data : comment
    }
    })


    // ======================================= delete comment ==============================================
    deleteComment = successResponse(async(req : Request , res : Response , next : NextFunction)=>{
        const {commentId} = req.params;

const commentExist = await this._commentRepo.findOne({
    filter : {_id : commentId}
})

if(!commentExist) throw new AppError("comment not found" , 404);

let post = null;
if( commentExist.onModel === onModelEnum.Post){
  post = await this._postRepo.findOne({ filter : {_id : commentExist.refId}});
}
else{
    const parent = await this._commentRepo.findOne({filter : {_id : commentExist.refId}});
    if(parent) post = await this._postRepo.findOne({filter : {_id : parent.refId}})
}


const isOwner = commentExist.createdBy.equals(req.user._id);
const isPostOwner = post?.createdBy.equals(req.user._id);
if(!isOwner && !isPostOwner) throw new AppError("not authorized to delete this comment" , 403);

const replies = await this._commentRepo.find({
    filter : {refId : commentExist._id , onModel : onModelEnum.Comment}
})

  const ids: Types.ObjectId[] = [commentExist._id , ...replies.map((r)=> r._id)];

const deleteData = {$set:{isDeleted : true , deletedAt : new Date() , deletedBy : req.user._id}}

await Promise.all([
     this._commentRepo.updateMany({
    filter : {_id : {$in : ids}},
    update : deleteData
}),

 this._notificaitonRepo.updateMany({
    filter : {target_id : {$in : ids} , from_model : NotificationFromEnum.comment},
    update : deleteData
})
])
return {
    message : "comment deleted"
}
    })


}



    

export default new CommentServices();