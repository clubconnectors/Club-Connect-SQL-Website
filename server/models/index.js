import sequelize from '../db/connection.js';

import User from './User.js';
import UserRole from './UserRole.js';
import UserFcmToken from './UserFcmToken.js';
import UserLikedClub from './UserLikedClub.js';
import UserManagedClub from './UserManagedClub.js';
import Club from './Club.js';
import ClubDepartment from './ClubDepartment.js';
import ClubMember from './ClubMember.js';
import Post from './Post.js';
import PostAttachment from './PostAttachment.js';
import EventRSVP from './EventRSVP.js';
import RsvpSessionAttendance from './RsvpSessionAttendance.js';
import EventInterest from './EventInterest.js';
import Task from './Task.js';
import TaskAssignee from './TaskAssignee.js';
import ClubMessage from './ClubMessage.js';
import Notification from './Notification.js';
import NotificationReadBy from './NotificationReadBy.js';
import Otp from './Otp.js';
import DeviceToken from './DeviceToken.js';

// ─── USER ASSOCIATIONS ───────────────────────────────────────────────────────
User.hasMany(UserRole, { foreignKey: 'userId', as: 'userRoles' });
UserRole.belongsTo(User, { foreignKey: 'userId', as: 'user' });

User.hasMany(UserFcmToken, { foreignKey: 'userId', as: 'userFcmTokens' });
UserFcmToken.belongsTo(User, { foreignKey: 'userId', as: 'user' });

User.hasMany(DeviceToken, { foreignKey: 'userId', as: 'deviceTokens' });
DeviceToken.belongsTo(User, { foreignKey: 'userId', as: 'user' });

User.belongsToMany(Club, { through: UserLikedClub, foreignKey: 'userId', otherKey: 'clubId', as: 'likedClubsList' });
Club.belongsToMany(User, { through: UserLikedClub, foreignKey: 'clubId', otherKey: 'userId', as: 'likedByUsers' });

User.belongsToMany(Club, { through: UserManagedClub, foreignKey: 'userId', otherKey: 'clubId', as: 'managedClubsList' });
Club.belongsToMany(User, { through: UserManagedClub, foreignKey: 'clubId', otherKey: 'userId', as: 'managingTeachers' });

// ─── CLUB ASSOCIATIONS ───────────────────────────────────────────────────────
Club.hasMany(ClubDepartment, { foreignKey: 'clubId', as: 'clubDepartments' });
ClubDepartment.belongsTo(Club, { foreignKey: 'clubId', as: 'club' });

Club.hasMany(ClubMember, { foreignKey: 'clubId', as: 'membersList' });
ClubMember.belongsTo(Club, { foreignKey: 'clubId', as: 'club' });

User.hasMany(ClubMember, { foreignKey: 'userId', as: 'clubMemberships' });
ClubMember.belongsTo(User, { foreignKey: 'userId', as: 'user' });

// ─── POST ASSOCIATIONS ───────────────────────────────────────────────────────
Club.hasMany(Post, { foreignKey: 'clubId', as: 'posts' });
Post.belongsTo(Club, { foreignKey: 'clubId', as: 'club' });

User.hasMany(Post, { foreignKey: 'authorId', as: 'authoredPosts' });
Post.belongsTo(User, { foreignKey: 'authorId', as: 'author' });

Post.hasMany(PostAttachment, { foreignKey: 'postId', as: 'attachmentsList' });
PostAttachment.belongsTo(Post, { foreignKey: 'postId', as: 'post' });

// ─── EVENT RSVP & INTEREST ASSOCIATIONS ──────────────────────────────────────
Post.hasMany(EventRSVP, { foreignKey: 'eventId', as: 'rsvpsList' });
EventRSVP.belongsTo(Post, { foreignKey: 'eventId', as: 'event' });

User.hasMany(EventRSVP, { foreignKey: 'userId', as: 'rsvps' });
EventRSVP.belongsTo(User, { foreignKey: 'userId', as: 'user' });

EventRSVP.hasMany(RsvpSessionAttendance, { foreignKey: 'rsvpId', as: 'sessionAttendances' });
RsvpSessionAttendance.belongsTo(EventRSVP, { foreignKey: 'rsvpId', as: 'rsvp' });

Post.hasMany(EventInterest, { foreignKey: 'eventId', as: 'interestsList' });
EventInterest.belongsTo(Post, { foreignKey: 'eventId', as: 'event' });

User.hasMany(EventInterest, { foreignKey: 'userId', as: 'eventInterests' });
EventInterest.belongsTo(User, { foreignKey: 'userId', as: 'user' });

// ─── TASK ASSOCIATIONS ───────────────────────────────────────────────────────
Club.hasMany(Task, { foreignKey: 'clubId', as: 'tasks' });
Task.belongsTo(Club, { foreignKey: 'clubId', as: 'club' });

Task.hasMany(TaskAssignee, { foreignKey: 'taskId', as: 'assignees' });
TaskAssignee.belongsTo(Task, { foreignKey: 'taskId', as: 'task' });

// ─── CLUB MESSAGES ──────────────────────────────────────────────────────────
Club.hasMany(ClubMessage, { foreignKey: 'clubId', as: 'messages' });
ClubMessage.belongsTo(Club, { foreignKey: 'clubId', as: 'club' });

User.hasMany(ClubMessage, { foreignKey: 'senderId', as: 'sentMessages' });
ClubMessage.belongsTo(User, { foreignKey: 'senderId', as: 'sender' });

// ─── NOTIFICATION ASSOCIATIONS ──────────────────────────────────────────────
User.hasMany(Notification, { foreignKey: 'userId', as: 'notifications' });
Notification.belongsTo(User, { foreignKey: 'userId', as: 'user' });

Club.hasMany(Notification, { foreignKey: 'clubId', as: 'notifications' });
Notification.belongsTo(Club, { foreignKey: 'clubId', as: 'club' });

Notification.hasMany(NotificationReadBy, { foreignKey: 'notificationId', as: 'readRecords' });
NotificationReadBy.belongsTo(Notification, { foreignKey: 'notificationId', as: 'notification' });

export {
    sequelize,
    User,
    UserRole,
    UserFcmToken,
    UserLikedClub,
    UserManagedClub,
    Club,
    ClubDepartment,
    ClubMember,
    Post,
    PostAttachment,
    EventRSVP,
    RsvpSessionAttendance,
    EventInterest,
    Task,
    TaskAssignee,
    ClubMessage,
    Notification,
    NotificationReadBy,
    Otp,
    DeviceToken,
};

export default {
    sequelize,
    User,
    UserRole,
    UserFcmToken,
    UserLikedClub,
    UserManagedClub,
    Club,
    ClubDepartment,
    ClubMember,
    Post,
    PostAttachment,
    EventRSVP,
    RsvpSessionAttendance,
    EventInterest,
    Task,
    TaskAssignee,
    ClubMessage,
    Notification,
    NotificationReadBy,
    Otp,
    DeviceToken,
};
