import z from "zod";
import { generalRules } from "../../common/utils/generalRules.js";

// =================================================== gql ===============================================

// ============================================= get profile Schema ================================================
export const getProfileSchema_gql = z.strictObject({
    authorization : z.string()
})

// ============================================= get Users Schema ================================================
export const getUserSchema_gql = z.strictObject({
    authorization : z.string(),
    _id : generalRules.id
})

// ============================================= update profile User Schema ================================================
export const updateProfileSchema = {
   body : z.strictObject({
    fName : generalRules.fName.optional(),
    lName : generalRules.lName.optional(),
    age : generalRules.age.optional(),
    gender : generalRules.gender.optional(),
    phone : generalRules.phone.optional(),
   })
}

//======================================  update password schema ===========================
export const updatePasswordSchema = {
    body : z.strictObject({
        oldPassword : generalRules.password,
        newPassword : generalRules.password,
        cPassword : generalRules.password
    }).superRefine((v,ctx)=>{
        if(v.newPassword !== v.cPassword){
            ctx.addIssue({
                code : "custom",
            message :"new password dont match cPassword",
            path: ["cPassword"]         
            })
        }
        if (v.oldPassword === v.newPassword) {
    ctx.addIssue({
        code: "custom",
        message: "new password must be different",
        path: ["newPassword"]
    });
}
    },{
    })
}

//======================================  forget password schema ===========================
export const forgetPasswordSchema = {
    body : z.strictObject({
        email : generalRules.email
    })
}

//======================================  reset password schema ===========================

export const resetPasswordSchema = {
    body : z.strictObject({
        email : generalRules.email,
        password : generalRules.password,
        otp : generalRules.otp
    })
}

//======================================  delete user schema ===========================

export const deleteUserSchema = {
    params : z.strictObject({
        userId : generalRules.id
    })
}