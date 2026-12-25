import mongoose, { Types } from "mongoose";
import { NotificationFromEnum, NotificationTypeEnum } from "../../common/enum/notification.enum.js";

export interface INotification{
    recipient_id : Types.ObjectId,
    sender_id : Types.ObjectId,
    type : NotificationTypeEnum,
    target_id : Types.ObjectId,
    is_read? : boolean,
    from_model : NotificationFromEnum,
    isDeleted ? : boolean,
    deletedAt? : Date,
    deletedBy? : Types.ObjectId
}

const notificationSchema = new mongoose.Schema<INotification>({
    recipient_id : {type : Types.ObjectId , ref : "User" , required : true },
    sender_id : {type : Types.ObjectId , ref : "User" , required : true },
    type : {type : String , enum : NotificationTypeEnum , required : true},
    target_id : {type : Types.ObjectId , refPath : "from_model" , required : true},
    from_model : {type : String , enum : NotificationFromEnum , required : true},
    is_read : {type : Boolean , default : false},
    isDeleted : Boolean,
    deletedAt : Date,
    deletedBy : {type : Types.ObjectId , ref : "User"}
} ,{
    strict : true ,
    strictQuery : true ,
    timestamps : {createdAt : "created_at"},

})

notificationSchema.pre(["find" , "findOne" , "findOneAndUpdate" , "countDocuments"], function(){
    const {paranoid,...rest} = this.getQuery();
    if(paranoid == true){
        this.setQuery({...rest})
    }else{
        this.setQuery({...rest , isDeleted : {$exists : false}})
    }
})

export const notificationModel = mongoose.models.Notification || mongoose.model<INotification>("Notification" , notificationSchema);