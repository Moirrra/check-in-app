import * as SQLite from 'expo-sqlite';
import dayjs from 'dayjs';

let dbInstance = null;

/**
 * 获取数据库实例
 */
const getDB = () => {
    if (!dbInstance) {
        throw new Error('Database not initialized. Call initDB() first.');
    }
    return dbInstance;
};

/**
 * 初始化数据库
 * 创建projects表和checkins表，如果表已存在则跳过
 *
 * @async
 * @returns {Promise<boolean>} 初始化成功返回true，失败返回false
 * @throws {Error} 数据库操作异常时打印错误信息
 * 
 * @example
 * await initDB();
 */
export const initDB = async () => {
    try {
        dbInstance = await SQLite.openDatabaseAsync('check-in-app.db');

        const db = getDB();
        // 创建projects表 - 存储打卡项目信息
        await db.execAsync(`
      CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT,
        color TEXT DEFAULT '#007AFF',
        create_date DATETIME DEFAULT CURRENT_TIMESTAMP,
        update_date DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

        // 创建checkins表 - 存储每个项目的打卡记录
        await db.execAsync(`
      CREATE TABLE IF NOT EXISTS checkins (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        checkin_date DATE NOT NULL,
        create_date DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        UNIQUE(project_id, checkin_date)
      );
    `);

        console.log('Database initialized successfully');
        return true;
    } catch (error) {
        console.error('Database initialization error:', error);
        return false;
    }
};

// ==================== Projects 操作 ====================

/**
 * 添加新项目
 * 
 * @async
 * @param {string} name - 项目名称（必填）
 * @param {string} [description=''] - 项目描述（可选）
 * @param {string} [color='#007AFF'] - 项目颜色代码（可选，默认蓝色）
 * @returns {Promise<Object>} 返回新增项目对象 {id, name, description, color}
 * @throws {Error} 数据库插入异常时抛出错误
 * 
 * @example
 * const project = await addProject('健身', '每天运动打卡', '#FF6B6B');
 */
export const addProject = async (name, description = '', color = '#007AFF') => {
    try {
        const db = getDB();
        const result = await db.runAsync(
            'INSERT INTO projects (name, description, color) VALUES (?, ?, ?)',
            [name, description, color]
        );
        return { id: result.lastInsertRowId, name, description, color };
    } catch (error) {
        console.error('Error adding project:', error);
        throw error;
    }
};

/**
 * 获取所有项目
 * 按创建时间倒序排列，最新创建的项目在前
 *
 * @async
 * @returns {Promise<Array>} 项目数组，为空时返回[]
 * @throws {Error} 数据库查询异常时返回空数组
 * 
 * @example
 * const projects = await getAllProjects();
 */
export const getAllProjects = async () => {
    try {
        const db = getDB();
        const result = await db.getAllAsync(
            'SELECT * FROM projects ORDER BY create_date DESC'
        );
        return result || [];
    } catch (error) {
        console.error('Error getting projects:', error);
        return [];
    }
};

/**
 * 获取单个项目详情
 * 
 * @async
 * @param {number} projectId - 项目ID
 * @returns {Promise<Object|null>} 返回项目对象，如果项目不存在返回null
 * @throws {Error} 数据库查询异常时返回null
 * 
 * @example
 * const project = await getProject(1);
 */
export const getProject = async (projectId) => {
    try {
        const db = getDB();
        const result = await db.getFirstAsync(
            'SELECT * FROM projects WHERE id = ?',
            [projectId]
        );
        return result;
    } catch (error) {
        console.error('Error getting project:', error);
        return null;
    }
};

/**
 * 更新项目信息
 * 修改项目名称、描述、颜色，自动更新update_date
 *
 * @async
 * @param {number} projectId - 项目ID
 * @param {string} name - 新的项目名称
 * @param {string} [description=''] - 新的项目描述
 * @param {string} [color='#007AFF'] - 新的项目颜色代码
 * @returns {Promise<boolean>} 更新成功返回true
 * @throws {Error} 数据库更新异常时抛出错误
 * 
 * @example
 * await updateProject(1, '健身运动', '每天坚持运动', '#FF6B6B');
 */
export const updateProject = async (projectId, name, description = '', color = '#007AFF') => {
    try {
        const db = getDB();
        await db.runAsync(
            'UPDATE projects SET name = ?, description = ?, color = ?, update_date = CURRENT_TIMESTAMP WHERE id = ?',
            [name, description, color, projectId]
        );
        return true;
    } catch (error) {
        console.error('Error updating project:', error);
        throw error;
    }
};

/**
 * 删除项目
 * 删除项目时会级联删除该项目的所有打卡记录
 *
 * @async
 * @param {number} projectId - 项目ID
 * @returns {Promise<boolean>} 删除成功返回true
 * @throws {Error} 数据库删除异常时抛出错误
 * 
 * @example
 * await deleteProject(1);
 */
export const deleteProject = async (projectId) => {
    try {
        const db = getDB();
        await db.runAsync('DELETE FROM projects WHERE id = ?', [projectId]);
        return true;
    } catch (error) {
        console.error('Error deleting project:', error);
        throw error;
    }
};

// ==================== Check-ins 操作 ====================

/**
 * 添加打卡记录
 * 同一个项目同一天只能打卡一次，重复打卡会抛出错误
 *
 * @async
 * @param {number} projectId - 项目ID
 * @param {Date|string|null} [date=null] - 打卡日期，不传则为今天，格式YYYY-MM-DD或Date对象
 * @returns {Promise<Object>} 返回新增打卡记录 {project_id, checkin_date}
 * @throws {Error} 同一天重复打卡或数据库异常时抛出错误
 * 
 * @example
 * // 今天打卡
 * await addCheckIn(1);
 * // 指定日期打卡（补卡）
 * await addCheckIn(1, '2026-01-28');
 */
export const addCheckIn = async (projectId, date = null) => {
    try {
        const checkinDate = date ? dayjs(date).format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD');
        const result = await db.runAsync(
            'INSERT INTO checkins (project_id, checkin_date) VALUES (?, ?)',
            [projectId, checkinDate]
        );
        return { project_id: projectId, checkin_date: checkinDate };
    } catch (error) {
        // 处理UNIQUE约束冲突 - 该日期已打卡
        if (error.message.includes('UNIQUE constraint failed')) {
            throw new Error('该日期已打卡');
        }
        console.error('Error adding checkIn:', error);
        throw error;
    }
};

/**
 * 取消打卡记录
 * 删除指定项目在指定日期的打卡记录
 *
 * @async
 * @param {number} projectId - 项目ID
 * @param {Date|string} date - 打卡日期，格式YYYY-MM-DD或Date对象
 * @returns {Promise<boolean>} 取消成功返回true
 * @throws {Error} 数据库删除异常时抛出错误
 * 
 * @example
 * await removeCheckIn(1, '2026-01-28');
 */
export const removeCheckIn = async (projectId, date) => {
    try {
        const db = getDB();
        const checkinDate = dayjs(date).format('YYYY-MM-DD');
        await db.runAsync(
            'DELETE FROM checkins WHERE project_id = ? AND checkin_date = ?',
            [projectId, checkinDate]
        );
        return true;
    } catch (error) {
        console.error('Error removing checkIn:', error);
        throw error;
    }
};

/**
 * 检查特定日期是否已打卡
 * 
 * @async
 * @param {number} projectId - 项目ID
 * @param {Date|string} date - 检查日期，格式YYYY-MM-DD或Date对象
 * @returns {Promise<boolean>} 已打卡返回true，未打卡返回false
 * @throws {Error} 异常情况返回false
 * 
 * @example
 * const hasChecked = await isCheckedIn(1, '2026-01-29');
 */
export const isCheckedIn = async (projectId, date) => {
    try {
        const db = getDB();
        const checkinDate = dayjs(date).format('YYYY-MM-DD');
        const result = await db.getFirstAsync(
            'SELECT id FROM checkins WHERE project_id = ? AND checkin_date = ?',
            [projectId, checkinDate]
        );
        return !!result;
    } catch (error) {
        console.error('Error checking checkIn:', error);
        return false;
    }
};

/**
 * 获取项目的所有打卡记录
 * 按日期倒序排列，最新打卡的记录在前
 *
 * @async
 * @param {number} projectId - 项目ID
 * @returns {Promise<Array>} 打卡日期数组 [{checkin_date: 'YYYY-MM-DD'}, ...]，无记录返回[]
 * @throws {Error} 异常返回空数组
 * 
 * @example
 * const checkIns = await getProjectCheckIns(1);
 */
export const getProjectCheckIns = async (projectId) => {
    try {
        const db = getDB();
        const result = await db.getAllAsync(
            'SELECT checkin_date FROM checkins WHERE project_id = ? ORDER BY checkin_date DESC',
            [projectId]
        );
        return result || [];
    } catch (error) {
        console.error('Error getting checkIns:', error);
        return [];
    }
};

/**
 * 获取项目指定月份的打卡记录
 * 返回该月份内所有打卡日期，按日期正序排列
 *
 * @async
 * @param {number} projectId - 项目ID
 * @param {number} year - 年份，如2026
 * @param {number} month - 月份，1-12
 * @returns {Promise<Array>} 该月份的打卡记录数组 [{checkin_date: 'YYYY-MM-DD'}, ...]
 * @throws {Error} 异常返回空数组
 * 
 * @example
 * // 获取2026年1月的打卡记录
 * const monthCheckIns = await getMonthCheckIns(1, 2026, 1);
 */
export const getMonthCheckIns = async (projectId, year, month) => {
    try {
        const db = getDB();
        const startDate = dayjs().year(year).month(month - 1).startOf('month').format('YYYY-MM-DD');
        const endDate = dayjs().year(year).month(month - 1).endOf('month').format('YYYY-MM-DD');

        const result = await db.getAllAsync(
            'SELECT checkin_date FROM checkins WHERE project_id = ? AND checkin_date BETWEEN ? AND ? ORDER BY checkin_date',
            [projectId, startDate, endDate]
        );
        return result || [];
    } catch (error) {
        console.error('Error getting month checkIns:', error);
        return [];
    }
};

/**
 * 获取项目的打卡统计数据
 * 统计累计打卡天数、当前连续打卡天数、最后打卡日期
 * 连续打卡定义：最后一次打卡是今天或昨天，且之后每天都有打卡
 *
 * @async
 * @param {number} projectId - 项目ID
 * @returns {Promise<Object>} 统计数据对象
 *   - total_days {number} 累计打卡总天数
 *   - consecutive_days {number} 当前连续打卡天数
 *   - last_checkin_date {string|null} 最后一次打卡日期(YYYY-MM-DD格式)
 * @throws {Error} 异常返回 {total_days: 0, consecutive_days: 0, last_checkin_date: null}
 * 
 * @example
 * const stats = await getCheckInStats(1);
 * // 返回: {total_days: 15, consecutive_days: 7, last_checkin_date: '2026-01-29'}
 */
export const getCheckInStats = async (projectId) => {
    try {
        const db = getDB();
        const allCheckIns = await db.getAllAsync(
            'SELECT checkin_date FROM checkins WHERE project_id = ? ORDER BY checkin_date DESC',
            [projectId]
        );

        // 没有打卡记录时返回初始值
        if (!allCheckIns.length) {
            return { total_days: 0, consecutive_days: 0, last_checkin_date: null };
        }

        const totalDays = allCheckIns.length;
        let consecutiveDays = 0;
        const today = dayjs().format('YYYY-MM-DD');
        let currentDate = dayjs(allCheckIns[0].checkin_date);

        // 如果最后一次打卡是今天或昨天，才开始计算连续打卡天数
        if (currentDate.isSame(today) || currentDate.isSame(dayjs().subtract(1, 'day'))) {
            consecutiveDays = 1;
            // 从第二条记录开始，逐条检查是否连续
            for (let i = 1; i < allCheckIns.length; i++) {
                const nextDate = dayjs(allCheckIns[i].checkin_date);
                // 如果当前日期的前一天等于下一条记录的日期，则连续
                if (currentDate.subtract(1, 'day').isSame(nextDate)) {
                    consecutiveDays++;
                    currentDate = nextDate;
                } else {
                    // 中断连续性，停止计数
                    break;
                }
            }
        }

        return {
            total_days: totalDays,
            consecutive_days: consecutiveDays,
            last_checkin_date: allCheckIns[0].checkin_date,
        };
    } catch (error) {
        console.error('Error getting stats:', error);
        return { total_days: 0, consecutive_days: 0, last_checkin_date: null };
    }
};
