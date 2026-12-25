import mongoose from "mongoose"
import {DB_URI_ONLINE } from "../config/config.service.js"

// NOTE : we should work on socialApp because lamada function if we want add smth

const connectionDB = async()=>{
    await mongoose.connect(DB_URI_ONLINE).then(()=>{
        console.log("DB connected successfully");
    }).catch(()=>{
        console.log("DB failed to connect");
    })
}

export default connectionDB