import {Request , Response, NextFunction } from "express";
import successResponse from "../../common/utils/success.response.js";
import userRepository from "../../DB/repositories/user.repository.js";
import { GraphQLError } from "graphql";
import { IUser } from "../../DB/models/user.model.js";
import { Encrypt } from './../../common/security/encrypt';
import { CompareSync, HashSync } from "../../common/security/hash.js";
import * as env from "../../config/config.service.js"
import { sendEmailOtp } from "../auth/auth.helper.js";
import redisService from "../../common/service/redis.service.js";
import { RoleEnum } from "../../common/enum/user.enum.js";
import { AppError } from "../../common/utils/globalErrorHandling.js";
import postRespository from "../../DB/repositories/post.respository.js";
import commentRepository from "../../DB/repositories/comment.repository.js";
import notificationRepository from "../../DB/repositories/notification.repository.js";
import { onModelEnum } from "../../common/enum/comment.enum.js";


class UserService{
    
    private readonly _userRepo = userRepository;
    private readonly _postRepo = postRespository;
    private readonly _commentRepo = commentRepository;
    private readonly _notificationRepo = notificationRepository;

    constructor(){}
    // ---------------------------------- rest api  -------------------------------------------------------------
    
    // ================================== get profile user =================================

    getProfile = successResponse((req : Request , res : Response , next : NextFunction) =>{
        return {data : {user : req.user}};
    })

    // ============================================ update profile ============================
    updateProfile = successResponse(async(req : Request , res : Response , next : NextFunction) =>{
    const {fName , lName , age , phone , gender} = req.body;
    const updateQuery: Partial<IUser> = {};
    
    if(fName !== undefined) updateQuery.fName = fName;
    if(lName !== undefined) updateQuery.lName = lName;
    if(age !== undefined) updateQuery.age = age;
    if(phone !== undefined) updateQuery.phone = Encrypt(phone);
    if(gender !== undefined) updateQuery.gender = gender;

    const user = await this._userRepo.findByIdAndUpdate({
        id : req.user._id,
        update : updateQuery
    })

    return{ message : "user updated" , data : {user}}
    })

    // ================================== update password =================================

 updatePassword = successResponse(async(req : Request , res : Response , next : NextFunction) =>{
    const {oldPassword , newPassword} = req.body;

    if(!await CompareSync({plainText : oldPassword , Encrypted : req.user.password})){
        throw new Error("invaild old password" , {cause : 400});
    }

    if(await CompareSync({plainText : newPassword , Encrypted : req.user.password})){
        throw new Error("the old password same new password" , {cause : 400});
    }

    req.user.password = await HashSync({plainText:newPassword , SALT_ROUNDS : env.SALT_ROUNDS});
    req.user.changeCredentialAt = Date.now();

    await req.user.save();
    
    return {
         message : "password updated successfully" , data :{user : req.user}
    }
})

//====================================== forget password ===========================

  forgetPassword = successResponse(async(req:Request , res : Response , next : NextFunction)=>{
    const {email} = req.body;
        
    await sendEmailOtp({
        email,
        subject : "forget_password",
        isConfirmed : true,
        eventOn : "forget_password"
    });
    
  })
    //====================================== reset password ===========================
     resetPassword = successResponse(async(req:Request,res : Response,next : NextFunction) =>{
    
    const {email , password , otp} = req.body;
    
    const emailLowerCase = email.toLowerCase()
    const otpValue = await redisService.getValue(redisService.otpEmailKey(emailLowerCase));
    if(!otpValue){
        throw new Error("otp is expired or email ivalid" , {cause : 400});
    }

    if(!await CompareSync({plainText : otp , Encrypted : otpValue})){
        throw new Error("otp invalid" , {cause : 400});
    }

    const user = await this._userRepo.findOneAndUpdate({
        filter : {email,
            isConfirmed : true
        },
        update : {
            password : await HashSync({plainText : password ,SALT_ROUNDS : env.SALT_ROUNDS}),
            changeCredentialAt : Date.now()
        }
    })

    if(!user){
        throw new Error("user not found or not confirmed yet" , {cause : 400});
    }

    await redisService.deleteKey(redisService.otpEmailKey(emailLowerCase));

    return{ message : "reset password done successfully"};
})

    //====================================== log out ============================
    logOut = successResponse(async(req : Request , res : Response ,next : NextFunction)=>{
    const {flag} = req.query;
    if(flag == "all"){
        req.user.changeCredentialAt = Date.now();
        req.user.save();
        await redisService.deleteKey(redisService.RevokeTokenKey(req.user._id));
    }else{
        await redisService.setValue({
            key : redisService.RevokeTokenKey(req.user._id , req.decoded.id),
            value : `${req.decoded.id}`,
            ttl : req.decoded.exp - Math.floor(Date.now()/1000)
        })
    }

    return { message : "log out successfully"}
    })

    //====================================== delete user ============================
    deleteUser = successResponse(async(req:Request , res : Response , next : NextFunction)=>{
        const {userId} = req.params;
        if(userId?.toString() == req.user._id.toString()) throw new AppError("you cant delete yourself" , 400)


        const user = await this._userRepo.findOne({
            filter : {_id : userId , isDeleted : {$ne : true} , role :{$ne : RoleEnum.admin}},
        })

        if(!user) throw new AppError("user not found or already deleted or its admin", 404);
        
        const deleteData = {$set:{
                isDeleted : true,
                deletedAt : new Date(),
                deletedBy : req.user._id,

                }}
            // posts
            const posts = await this._postRepo.find({filter : {createdBy : user._id}});
            const postIds = posts.map( p => p._id );
            
            //comments
            const comments = await this._commentRepo.find({
                filter :{
                    $or :[
                        {createdBy : user._id},
                        ...(postIds.length
                            ? [{refId : {$in : postIds}, onModel : onModelEnum.Post}]
                            : [])
                    ]
                }
            })

            const commentIds = comments.map(c=>c._id);
            
            // replies comments
            const replies  = commentIds.length ? await this._commentRepo.find({
                filter : {refId : {$in : commentIds} , onModel : onModelEnum.Comment}
            }) : [];

            const allCommentIds = [...commentIds , ...replies.map(r => r._id)];

        await Promise.all([
            this._userRepo.updateOne({filter : {_id : user._id} , update : deleteData}),
            this._postRepo.updateMany({filter : {_id : {$in : postIds}} , update : deleteData}),
            this._commentRepo.updateMany({filter : {_id : {$in : allCommentIds}} , update : deleteData}),
            this._notificationRepo.updateMany({filter : {
                $or : [
                    {recipient_id : user._id},
                    {sender_id : user._id},
                    {target_id : {$in : [...postIds , ...allCommentIds]}}
                ]
            } , update : deleteData})
        ])
        return {
            message : "user deleted successfully"
        }
        
    })
    // ------------------------------------ graphql api  -----------------------------------------------------------
    
    // ======================================= get all users graphQL ================================================
    getAllusersGraphQL = async()=>{
        return await this._userRepo.find({filter : {}});
    }

    // ======================================= get specific user graphQL ================================================
    getSpecificUserGraphQL = async(args : any)=>{
        const {_id} = args;
        const userExist = await this._userRepo.findById({id : _id});
        if(!userExist) throw new GraphQLError("user not exist");
        return userExist;

    } 
}

export default new UserService();