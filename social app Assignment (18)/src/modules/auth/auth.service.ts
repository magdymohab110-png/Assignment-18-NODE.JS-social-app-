import { NextFunction, Request, Response } from "express"

import {IUser} from "../../DB/models/user.model.js"
import { userModel } from "../../DB/models/user.model.js"
import { AppError } from "../../common/utils/globalErrorHandling.js"
// import { HydratedDocument } from "mongoose"
import  UserRepository  from "../../DB/repositories/user.repository.js"
import { CompareSync, HashSync } from "../../common/security/hash.js"
import { Encrypt } from "../../common/security/encrypt.js"
import { generate_otp, sendEmail } from "../../common/service/sendEmail.js"
import * as env from "../../config/config.service.js"
import RedisService from "../../common/service/redis.service.js"
import { eventEmitter } from "../../common/utils/events.js"
import emailTemplate from "../../common/utils/otp-email-template.js"
import { ProviderEnum } from "../../common/enum/user.enum.js"
import { randomUUID } from "node:crypto"
import jwt from "jsonwebtoken"
import { HydratedDocument } from "mongoose"
import { S3Service } from './../../common/service/s3.service';
import { StoreEnum } from "../../common/enum/multer.enum.js"
import successResponse from "../../common/utils/success.response.js"
import { sendEmailOtp } from "./auth.helper.js"
import { OAuth2Client } from "google-auth-library"

const client = new OAuth2Client();

class AuthService {

    private readonly _userRepo = UserRepository
    private readonly _userModel = userModel

    private readonly s3Service = new S3Service()
    constructor(){}

    //============================================== sign Up ==========================================
    
    signUp = successResponse(async(req : Request , res : Response , next : NextFunction)=>{
        const {fName , lName , email , password , phone} : IUser = req.body;
        const emailToLowerCase = email.toLowerCase();

        const userExist = await this._userRepo.findOne({filter : {email : emailToLowerCase , paranoid : true}});
        if(userExist){
            throw new AppError("email already exists" , 409);
        }

        const user = await this._userRepo.create({
            fName ,
            lName ,
            email : emailToLowerCase,
            password : await HashSync({plainText : password! ,  SALT_ROUNDS : env.SALT_ROUNDS}),
            phone : Encrypt(phone!),
            provider : ProviderEnum.system,
        } as Partial<IUser>)


        const otp : string = await generate_otp();
        const otpHash = await HashSync({plainText : otp , SALT_ROUNDS : env.SALT_ROUNDS});

        await RedisService.setValue({
            key : RedisService.otpEmailKey(emailToLowerCase),
            value : otpHash,
            ttl : env.OTP_EMAIL
        });

        eventEmitter.emit("confirm_email" , async()=>{
            await sendEmail({
                to : email ,
                subject : "confirm email from social app",
                html : await emailTemplate({
                    userName : fName,
                    appName : "social app",
                    otp,
                    expiryMinutes : (env.OTP_EMAIL / 60),
                })
            })
        })

        

         return {
                statusCode : 201 ,message : "user created successfully" , data : user
            }
    })

    //============================================== confirm email ==========================================

    confirmEmail = (successResponse(async(req : Request,res : Response , next : NextFunction)=>{
          const {otp,email} = req.body;
        const otpValue = await RedisService.getValue(RedisService.otpEmailKey(email));
        if(!otpValue){
            throw new AppError("otp is expired" , 400);
            }
        if(!await CompareSync({plainText : otp , Encrypted : otpValue})){
            throw new AppError("otp is invalid" , 400);
        }

        const user = await this._userRepo.findOneAndUpdate({
            filter : {
                email : email.toLowerCase(),
                isConfirmed : {$exists : false}
            },
            update : {
                isConfirmed : true
            }
        })

        if(!user) throw new AppError("user not found" , 400);

        await RedisService.deleteKey(RedisService.otpEmailKey(email));
        
            return {
                message : "email confirmed successfully" , data : user}}))

    //============================================== sign In ==========================================

    signin = successResponse(async(req : Request,res : Response , next : NextFunction)=>{
 const {email , password} = req.body;

        const user = await this._userRepo.findOne({filter : {email : email.toLowerCase() 
            , isConfirmed : {$exists : true},
            provider : ProviderEnum.system 
        }});
        if(!user) throw new AppError("email not exist" , 404);

        if(!await CompareSync({plainText : password , Encrypted : user.password!}))
            throw new AppError("password is invalid" , 400);

         const tokenId = randomUUID();

         const access_token = jwt.sign({id : user._id} , env.ACCESS_TOKEN_SIGNTURE , {
            expiresIn : env.ACCESS_TOKEN_EXP,
            jwtid : tokenId
         } )

         const refresh_token = jwt.sign({id : user._id} , env.REFRESH_TOKEN_SIGNTURE , {
            expiresIn : env.REFRESH_TOKEN_EXP,
            jwtid : tokenId
         })

             
            return {
                message : "Done" , data : {user , access_token , refresh_token}
            }
    })
    //============================================== resend otp ==========================================
    resendOtp = successResponse(async(req : Request , res: Response , next : NextFunction)=>{
        const {email} = req.body as {email : string};
        await sendEmailOtp({
             email,
        isConfirmed : false,
        subject : "confirm_email",
        eventOn : "confirm_email"
        })

        return{
            message : "operation of otp done sucessfully"
        }

    })

    //============================================== sign up with gmail ==========================================
    signUpWithGmail = successResponse(async(req : Request , res : Response , next : NextFunction)=>{
        const {idToken} = req.body;

  const verifyToken = await client.verifyIdToken({
      idToken,
      audience: env.CLIENT_ID_GOOGLE,  
     });
     const payload = verifyToken.getPayload();

     const {email,email_verified , picture, given_name, family_name} = payload!
      if (!email) {
          throw new AppError("Google account email is required", 400);
      }
     let user =  await this._userRepo.findOne({
          filter : {email : email.toLocaleLowerCase() , paranoid : true}
     })

     if (user?.isDeleted) throw new AppError("account is deleted", 403);

     if(!user){
        user = await this._userRepo.create({
            email,
            isConfirmed : email_verified,
            profileImage : picture ,
            fName : given_name,
            lName : family_name,
            provider : ProviderEnum.google
        } as Partial<IUser>) ?? null
        if (!user) {
            throw new AppError("Failed to create user", 500);
        }
     }

     if(user.provider == ProviderEnum.system){
        throw new AppError("the account already exist on system please log in" , 400);
     }

         const tokenId = randomUUID();

     const access_token = jwt.sign({id : user._id}, env.ACCESS_TOKEN_SIGNTURE,{
        expiresIn : env.ACCESS_TOKEN_EXP,
        jwtid : tokenId
     })

     const refresh_token = jwt.sign({id : user._id} , env.REFRESH_TOKEN_SIGNTURE,{
        expiresIn : env.REFRESH_TOKEN_EXP,
        jwtid : tokenId
     })

     return {
        message : "user logged in with google successfully",
        data : {access_token , refresh_token}
     }
    })

    //============================================== refresh token ==========================================
     refreshToken = successResponse(async(req : Request , res : Response , next : NextFunction)=>{    
        const {authorization} = req.headers;

        if(!authorization){
        throw new AppError("refresh token is required" , 400);
        }

        const verifyToken = jwt.verify(authorization, env.REFRESH_TOKEN_SIGNTURE);
        if (typeof verifyToken === "string" || typeof verifyToken.iat !== "number") {
        throw new AppError("invalid refresh token", 401);
        }

        if( Math.floor(Date.now() / 1000) < verifyToken.iat + env.ACCESS_TOKEN_EXP){
        throw new AppError("access token is still valid" , 400);
        }

        const user = await this._userRepo.findById({
            id : verifyToken.id
        })



        if(!user){
        throw new Error("user not exist" , {cause : 404});
        }

          const access_token = jwt.sign({id : user._id} , env.ACCESS_TOKEN_SIGNTURE,{
            expiresIn : env.ACCESS_TOKEN_EXP,
        jwtid: verifyToken.jti ?? randomUUID()
        })

        return { message : "access token created successfully" , data : {access_token}}
    
    })

    
    //============================================== test ==========================================

   test = (successResponse(async(req : Request , res: Response , next : NextFunction)=>{

    const user : HydratedDocument<IUser>[] = await this._userModel.insertMany([{
            fName: "mohab" ,
            lName : "magdy" ,
            email : `mohab+${Date.now()}@gmail.com`,
            password :"123123asdas",
            phone : "01285192056",
            provider : ProviderEnum.system,
            age : 20
        }] as any)
      return {
            data : user
        }
   }))
    // ================================= upload file  ===========================================

   upload = (successResponse(async(req : Request , res: Response , next : NextFunction)=>{
    const key = await this.s3Service.uploadFile({
        file : req.file!,
        path : "users" 
    })

    return{
        data : key
    }
   }))
    // ================================= upload large file  ===========================================
    
    uploadLargeFile = (successResponse(async(req : Request , res: Response , next : NextFunction)=>{

    const key = await this.s3Service.uploadLargeFile({
        file : req.file!,
        path : "users",         
    })

    return{
        data : key
    }
   }))

    // ================================= upload files  ===========================================

   uploadFiles = (successResponse(async(req : Request , res: Response , next : NextFunction)=>{

    const keys = await this.s3Service.uploadFiles({
        files : req.files as Express.Multer.File[],
        path : "attachments",  
    })

    return{
        data : keys
    }
   }))

    // ================================= get upload file  ===========================================

     getFile = (successResponse(async(req : Request , res: Response , next : NextFunction)=>{}))

         // ================================= create Pre Signed url  ===========================================

    createPreSignedForUrl = (successResponse(async(req : Request , res : Response , next : NextFunction)=>{
        const {fileName , ContentType} = req.body;
        const {url} = await this.s3Service.createPreSignedUrl({
            path : `${req.user._id}/attachments`,
            fileName,
            ContentType
        })

        return {
            data : {url}
        }
    })) 
}   



export default new AuthService()