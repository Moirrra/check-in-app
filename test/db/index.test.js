// 在加载被测模块前，先 mock expo-sqlite，避免加载真实 Expo 模块链
jest.mock('expo-sqlite', () => {
    return {
        openDatabaseAsync: async () => {
            const projects = [];
            const checkins = [];
            return {
                execAsync: async () => Promise.resolve(),
                runAsync: async (sql, params = []) => {
                    // 支持简单的 INSERT/UPDATE/DELETE 操作模拟
                    if (sql.startsWith('INSERT INTO projects')) {
                        const id = projects.length + 1;
                        const [name, description, color] = params;
                        const now = new Date().toISOString();
                        projects.push({ id, name, description, color, create_date: now, update_date: now });
                        return { lastInsertRowId: id };
                    }
                    if (sql.startsWith('INSERT INTO checkins')) {
                        const id = checkins.length + 1;
                        const [project_id, checkin_date] = params;
                        if (checkins.find(c => c.project_id === project_id && c.checkin_date === checkin_date)) {
                            const err = new Error('UNIQUE constraint failed');
                            throw err;
                        }
                        const now = new Date().toISOString();
                        checkins.push({ id, project_id, checkin_date, create_date: now });
                        return { lastInsertRowId: id };
                    }
                    if (sql.startsWith('UPDATE projects')) {
                        const [name, description, color, id] = params;
                        const p = projects.find(x => x.id === id);
                        if (p) { p.name = name; p.description = description; p.color = color; p.update_date = new Date().toISOString(); }
                        return {};
                    }
                    if (sql.startsWith('DELETE FROM projects')) {
                        const [id] = params;
                        const idx = projects.findIndex(p => p.id === id);
                        if (idx >= 0) projects.splice(idx, 1);
                        return {};
                    }
                    if (sql.startsWith('DELETE FROM checkins')) {
                        const [project_id, checkin_date] = params;
                        const idx = checkins.findIndex(c => c.project_id === project_id && c.checkin_date === checkin_date);
                        if (idx >= 0) checkins.splice(idx, 1);
                        return {};
                    }
                    return {};
                },
                getAllAsync: async (sql, params = []) => {
                    if (sql.includes('FROM projects')) {
                        return projects.slice().sort((a, b) => b.create_date.localeCompare(a.create_date));
                    }
                    if (sql.includes('FROM checkins')) {
                        if (sql.includes('BETWEEN')) {
                            const [projectId, start, end] = params;
                            return checkins.filter(c => c.project_id === projectId && c.checkin_date >= start && c.checkin_date <= end)
                                .sort((a, b) => a.checkin_date.localeCompare(b.checkin_date));
                        }
                        const [projectId] = params;
                        return checkins.filter(c => c.project_id === projectId).sort((a, b) => b.checkin_date.localeCompare(a.checkin_date));
                    }
                    return [];
                },
                getFirstAsync: async (sql, params = []) => {
                    if (sql.includes('FROM projects WHERE id = ?')) {
                        const id = params[0];
                        return projects.find(p => p.id === id) || null;
                    }
                    if (sql.includes('SELECT id FROM checkins')) {
                        const [projectId, date] = params;
                        const found = checkins.find(c => c.project_id === projectId && c.checkin_date === date);
                        return found ? { id: found.id } : null;
                    }
                    return null;
                }
            };
        }
    };
});

// 使用 CommonJS require 加载被测模块
const {
    initDB,
    addProject,
    getAllProjects,
    getProject,
    updateProject,
    deleteProject,
    addCheckIn,
    removeCheckIn,
    isCheckedIn,
    getProjectCheckIns,
    getMonthCheckIns,
    getCheckInStats,
} = require('../../src/db/index');

describe('Database Operations', () => {
    let dbInitialized = false;

    beforeAll(async () => {
        try {
            const result = await initDB();
            if (result) {
                dbInitialized = true;
            } else {
                throw new Error('initDB returned false');
            }
        } catch (error) {
            console.error('❌ 数据库初始化失败:', error.message);
            dbInitialized = false;
        }
    });

    // 如果初始化失败，跳过所有测试
    describe('Projects Operations', () => {
        beforeAll(() => {
            if (!dbInitialized) {
                this.skip();
            }
        });

        let projectId;

        test('添加新项目', async () => {
            expect(dbInitialized).toBe(true);
            const project = await addProject('健身', '每天运动打卡', '#FF6B6B');
            expect(project).toHaveProperty('id');
            expect(project.name).toBe('健身');
            projectId = project.id;
        });

        test('获取所有项目', async () => {
            expect(dbInitialized).toBe(true);
            const projects = await getAllProjects();
            expect(Array.isArray(projects)).toBe(true);
            expect(projects.length).toBeGreaterThan(0);
        });

        test('获取单个项目详情', async () => {
            expect(dbInitialized).toBe(true);
            const project = await getProject(projectId);
            expect(project).not.toBeNull();
            expect(project.id).toBe(projectId);
        });

        test('更新项目信息', async () => {
            expect(dbInitialized).toBe(true);
            const result = await updateProject(projectId, '健身运动', '坚持运动', '#00FF00');
            expect(result).toBe(true);
            const updated = await getProject(projectId);
            expect(updated.name).toBe('健身运动');
        });

        test('删除项目', async () => {
            expect(dbInitialized).toBe(true);
            const result = await deleteProject(projectId);
            expect(result).toBe(true);
            const deleted = await getProject(projectId);
            expect(deleted).toBeNull();
        });
    });

    describe('Check-ins Operations', () => {
        beforeAll(function () {
            if (!dbInitialized) {
                this.skip();
            }
        });

        let projectId;

        beforeAll(async () => {
            if (dbInitialized) {
                const project = await addProject('学习编程', '每天学习打卡', '#007AFF');
                projectId = project.id;
            }
        });

        test('添加今天的打卡记录', async () => {
            expect(dbInitialized).toBe(true);
            const checkIn = await addCheckIn(projectId);
            expect(checkIn.project_id).toBe(projectId);
        });

        test('重复打卡同一天应该报错', async () => {
            expect(dbInitialized).toBe(true);
            await expect(addCheckIn(projectId)).rejects.toThrow('该日期已打卡');
        });

        test('补打卡指定日期', async () => {
            expect(dbInitialized).toBe(true);
            const checkIn = await addCheckIn(projectId, '2026-01-25');
            expect(checkIn.checkin_date).toBe('2026-01-25');
        });

        test('检查打卡状态', async () => {
            expect(dbInitialized).toBe(true);
            const hasChecked = await isCheckedIn(projectId, '2026-01-25');
            expect(hasChecked).toBe(true);
        });

        test('获取项目所有打卡记录', async () => {
            expect(dbInitialized).toBe(true);
            const checkIns = await getProjectCheckIns(projectId);
            expect(Array.isArray(checkIns)).toBe(true);
        });

        test('获取月份打卡记录', async () => {
            expect(dbInitialized).toBe(true);
            const monthCheckIns = await getMonthCheckIns(projectId, 2026, 1);
            expect(Array.isArray(monthCheckIns)).toBe(true);
        });

        test('获取打卡统计', async () => {
            expect(dbInitialized).toBe(true);
            const stats = await getCheckInStats(projectId);
            expect(stats.total_days).toBeGreaterThan(0);
        });

        test('取消打卡', async () => {
            expect(dbInitialized).toBe(true);
            await removeCheckIn(projectId, '2026-01-25');
            const hasChecked = await isCheckedIn(projectId, '2026-01-25');
            expect(hasChecked).toBe(false);
        });

        afterAll(async () => {
            if (dbInitialized && projectId) {
                await deleteProject(projectId);
            }
        });
    });
});