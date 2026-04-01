class JVMMemoryModel {
    constructor() {
        this.currentStep = 0;
        this.isRunning = false;
        this.animationSpeed = 5;
        this.objects = [];
        this.objectCounter = 0;
        this.currentPopup = null;
        this.memoryStats = {
            eden: { capacity: 400, used: 0 },
            survivor0: { capacity: 120, used: 0 },
            survivor1: { capacity: 120, used: 0 },
            old: { capacity: 660, used: 0 },
            stack: { capacity: 260, used: 0 },
            native: { capacity: 260, used: 0 }
        };
        
        this.steps = [
            {
                description: "JVM启动，初始化内存区域",
                actions: [this.initMemory.bind(this)]
            },
            {
                description: "创建对象实例，首先分配到Eden区",
                actions: [this.createObjectInEden.bind(this)]
            },
            {
                description: "创建更多对象，Eden区逐渐填满",
                actions: [this.createMultipleObjects.bind(this)]
            },
            {
                description: "Eden区填满，触发Minor GC - 年轻代垃圾回收",
                actions: [this.performMinorGC.bind(this)]
            },
            {
                description: "对象年龄增长，从Survivor 0区移动到Survivor 1区",
                actions: [this.promoteToSurvivor.bind(this)]
            },
            {
                description: "再次Minor GC，对象年龄继续增长",
                actions: [this.performMinorGC.bind(this)]
            },
            {
                description: "对象年龄达到阈值，晋升到老年代",
                actions: [this.promoteToOld.bind(this)]
            },
            {
                description: "老年代空间不足，触发Full GC - 全局垃圾回收",
                actions: [this.performFullGC.bind(this)]
            },
            {
                description: "方法执行，在虚拟机栈中创建栈帧",
                actions: [this.createStackFrame.bind(this)]
            },
            {
                description: "方法调用本地方法，创建本地方法栈帧",
                actions: [this.createNativeStackFrame.bind(this)]
            },
            {
                description: "本地方法执行完成，销毁本地方法栈帧",
                actions: [this.destroyNativeStackFrame.bind(this)]
            },
            {
                description: "方法返回，销毁栈帧",
                actions: [this.destroyStackFrame.bind(this)]
            },
            {
                description: "程序计数器更新，指向下一条指令",
                actions: [this.updateProgramCounter.bind(this)]
            }
        ];
        
        this.init();
    }
    
    init() {
        this.setupEventListeners();
        this.updateStatus('就绪');
        this.updateStepCounter();
        this.updateMemoryStats();
        this.initTooltips();
        this.initKeyboardNavigation();
    }
    
    setupEventListeners() {
        document.getElementById('startBtn').addEventListener('click', () => this.togglePlay());
        document.getElementById('resetBtn').addEventListener('click', () => this.reset());
        document.getElementById('stepBtn').addEventListener('click', () => this.step());
        
        document.getElementById('speedRange').addEventListener('input', (e) => {
            this.animationSpeed = parseInt(e.target.value);
            const speedText = ['极慢', '很慢', '慢', '较慢', '中速', '较快', '快', '很快', '极快', '最快'];
            document.getElementById('speedValue').textContent = speedText[this.animationSpeed - 1];
        });
        
        document.getElementById('memoryType').addEventListener('change', (e) => {
            this.filterMemoryRegions(e.target.value);
        });
        
        // 添加内存区域点击事件
        document.querySelectorAll('.memory-region').forEach(region => {
            region.addEventListener('click', (e) => {
                const regionId = e.currentTarget.id;
                this.highlightRegion(regionId);
                this.showRegionInfo(regionId);
            });
        });
        
        // 添加区域标题点击事件
        document.querySelectorAll('.memory-section').forEach(section => {
            const heading = section.querySelector('h2');
            if (heading) {
                heading.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const sectionType = section.querySelector('.shared-regions') ? 'shared' : 'private';
                    this.showRegionInfo(sectionType);
                });
            }
        });
        
        // 添加子区域点击事件
        document.querySelectorAll('.sub-subregion').forEach(subregion => {
            subregion.addEventListener('click', (e) => {
                e.stopPropagation();
                const subregionId = subregion.id;
                this.showRegionInfo(subregionId);
            });
        });
        
        // 添加帮助按钮事件
        document.getElementById('helpBtn').addEventListener('click', () => {
            this.showHelp();
        });
        
        // 添加模态框关闭事件
        document.querySelector('.close').addEventListener('click', () => {
            this.hideHelp();
        });
        
        // 点击模态框外部关闭
        document.getElementById('helpModal').addEventListener('click', (e) => {
            if (e.target.id === 'helpModal') {
                this.hideHelp();
            }
        });
    }
    
    initTooltips() {
        // 清理所有现有的tooltip和事件监听器
        this.clearAllTooltips();
        
        // 创建全局tooltip元素
        this.globalTooltip = document.createElement('div');
        this.globalTooltip.className = 'global-tooltip';
        this.globalTooltip.style.cssText = `
            position: fixed;
            background: rgba(10, 14, 23, 0.95);
            color: white;
            padding: 6px 10px;
            border-radius: 4px;
            border: 1px solid #00ffff;
            font-size: 10px;
            z-index: 99999;
            pointer-events: none;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5);
            max-width: 200px;
            word-wrap: break-word;
            opacity: 0;
            transition: opacity 0.2s ease;
        `;
        document.body.appendChild(this.globalTooltip);
        
        // 获取所有带data-tooltip的元素
        const elements = document.querySelectorAll('[data-tooltip]');
        
        // 为每个元素添加事件监听器
        elements.forEach(element => {
            element.addEventListener('mouseenter', (e) => {
                const tooltipText = element.getAttribute('data-tooltip');
                this.showGlobalTooltip(e, tooltipText);
            });
            
            element.addEventListener('mouseleave', () => {
                this.hideGlobalTooltip();
            });
        });
    }
    
    clearAllTooltips() {
        // 移除所有tooltip元素
        const tooltips = document.querySelectorAll('.tooltip, #global-tooltip, .simple-tooltip, .tooltip-simple, .tooltip-new, .global-tooltip');
        tooltips.forEach(tooltip => {
            if (tooltip.parentNode) {
                tooltip.parentNode.removeChild(tooltip);
            }
        });
        this.globalTooltip = null;
    }
    
    showGlobalTooltip(event, text) {
        if (!this.globalTooltip) return;
        
        // 更新tooltip内容
        this.globalTooltip.textContent = text;
        
        // 设置位置
        const rect = event.target.getBoundingClientRect();
        this.globalTooltip.style.left = (rect.left + rect.width / 2 - this.globalTooltip.offsetWidth / 2) + 'px';
        this.globalTooltip.style.top = (rect.top - this.globalTooltip.offsetHeight - 10) + 'px';
        
        // 显示tooltip
        this.globalTooltip.style.opacity = '1';
    }
    
    hideGlobalTooltip() {
        if (this.globalTooltip) {
            this.globalTooltip.style.opacity = '0';
        }
    }
    
    initKeyboardNavigation() {
        // 键盘导航支持
        document.addEventListener('keydown', (e) => {
            switch(e.key) {
                case ' ': // 空格键
                    e.preventDefault();
                    this.togglePlay();
                    break;
                case 'n': // N键 - 下一步
                case 'N':
                    e.preventDefault();
                    this.step();
                    break;
                case 'r': // R键 - 重置
                case 'R':
                    e.preventDefault();
                    this.reset();
                    break;
                case 'h': // H键 - 帮助
                case 'H':
                    e.preventDefault();
                    this.showHelp();
                    break;
            }
        });
    }
    
    togglePlay() {
        if (this.isRunning) {
            this.pause();
            document.getElementById('startBtn').textContent = '继续演示';
        } else {
            this.play();
            document.getElementById('startBtn').textContent = '暂停演示';
        }
    }
    
    play() {
        this.isRunning = true;
        this.updateStatus('运行中');
        this.runSteps();
    }
    
    pause() {
        this.isRunning = false;
        this.updateStatus('已暂停');
    }
    
    reset() {
        this.pause();
        this.currentStep = 0;
        this.objects = [];
        this.objectCounter = 0;
        this.clearObjects();
        this.updateStepCounter();
        this.updateDescription();
        this.updateStatus('就绪');
        this.removeAllHighlights();
        document.getElementById('startBtn').textContent = '开始演示';
        this.updateMemoryStats();
        this.clearFlowVisualization();
    }
    
    step() {
        if (this.currentStep < this.steps.length) {
            this.executeStep(this.currentStep);
            this.currentStep++;
            this.updateStepCounter();
            this.updateDescription();
            this.updateMemoryStats();
        } else {
            this.updateStatus('演示完成');
        }
    }
    
    runSteps() {
        if (!this.isRunning || this.currentStep >= this.steps.length) {
            if (this.currentStep >= this.steps.length) {
                this.updateStatus('演示完成');
                document.getElementById('startBtn').textContent = '开始演示';
            }
            return;
        }
        
        this.executeStep(this.currentStep);
        this.currentStep++;
        this.updateStepCounter();
        this.updateDescription();
        this.updateMemoryStats();
        
        setTimeout(() => {
            this.runSteps();
        }, 2000 - (this.animationSpeed * 150));
    }
    
    executeStep(stepIndex) {
        const step = this.steps[stepIndex];
        step.actions.forEach(action => action());
    }
    
    initMemory() {
        this.highlightRegion('methodArea');
        setTimeout(() => {
            this.highlightRegion('heapArea');
            setTimeout(() => {
                this.highlightRegion('stackArea');
                setTimeout(() => {
                    this.highlightRegion('nativeArea');
                    setTimeout(() => {
                        this.highlightRegion('pcArea');
                        setTimeout(() => {
                            this.removeAllHighlights();
                            this.showMessage('JVM内存区域初始化完成');
                            this.showNotification('JVM内存模型初始化完成', 'success');
                        }, 500);
                    }, 500);
                }, 500);
            }, 500);
        }, 500);
    }
    
    createObjectInEden() {
        this.highlightRegion('heapArea');
        this.createObject('eden', 'Obj1');
        this.showMessage('在Eden区创建对象实例');
        this.showNotification('创建对象 Obj1 到 Eden区', 'info');
    }
    
    createMultipleObjects() {
        this.highlightRegion('heapArea');
        const objectNames = ['Obj2', 'Obj3', 'Obj4', 'Obj5'];
        
        objectNames.forEach((name, index) => {
            setTimeout(() => {
                this.createObject('eden', name);
                this.showNotification(`创建对象 ${name} 到 Eden区`, 'info');
            }, index * 300);
        });
        
        setTimeout(() => {
            this.showMessage('在Eden区创建多个对象实例');
        }, objectNames.length * 300);
    }
    
    promoteToSurvivor() {
        this.highlightRegion('heapArea');
        this.moveObjectsBetweenRegions('eden', 'survivor0');
        this.showMessage('对象从Eden区移动到Survivor 0区');
        this.showNotification('对象从 Eden区 移动到 Survivor 0区', 'info');
    }
    
    promoteToOld() {
        this.highlightRegion('heapArea');
        this.moveObjectsBetweenRegions('survivor1', 'old');
        this.showMessage('对象年龄达到阈值，晋升到老年代');
        this.showNotification('对象从 Survivor 1区 晋升到 老年代', 'info');
    }
    
    createStackFrame() {
        this.highlightRegion('stackArea');
        const stackFrame = document.getElementById('stackFrame');
        stackFrame.innerHTML = '<div class="stack-frame-content">方法: main()<br>局部变量表<br>操作数栈<br>动态链接<br>方法出口</div>';
        stackFrame.classList.add('active');
        this.showMessage('方法执行，创建栈帧');
        this.showNotification('创建虚拟机栈帧', 'success');
    }
    
    createNativeStackFrame() {
        this.highlightRegion('nativeArea');
        const nativeFrame = document.getElementById('nativeFrame');
        nativeFrame.innerHTML = '<div class="native-frame-content">本地方法: nativeMethod()<br>JNI环境<br>本地变量</div>';
        nativeFrame.classList.add('active');
        this.showMessage('方法调用本地方法，创建本地方法栈帧');
        this.showNotification('创建本地方法栈帧', 'success');
    }
    
    destroyNativeStackFrame() {
        this.highlightRegion('nativeArea');
        const nativeFrame = document.getElementById('nativeFrame');
        nativeFrame.innerHTML = '<div class="native-frame-placeholder"><p>本地方法执行时创建栈帧</p><p class="frame-info">服务于Native方法（如JNI调用）</p></div>';
        nativeFrame.classList.remove('active');
        this.showMessage('本地方法执行完成，销毁本地方法栈帧');
        this.showNotification('销毁本地方法栈帧', 'info');
    }
    
    destroyStackFrame() {
        this.highlightRegion('stackArea');
        const stackFrame = document.getElementById('stackFrame');
        stackFrame.innerHTML = '<div class="stack-frame-placeholder"><p>方法执行时创建栈帧</p><p class="frame-info">包含：局部变量表、操作数栈、动态链接、方法出口</p></div>';
        stackFrame.classList.remove('active');
        this.showMessage('方法返回，销毁栈帧');
        this.showNotification('销毁虚拟机栈帧', 'info');
    }
    
    updateProgramCounter() {
        this.highlightRegion('pcArea');
        const pcCounter = document.getElementById('pcCounter');
        const newValue = parseInt(pcCounter.textContent) + 1;
        pcCounter.textContent = newValue;
        
        // 添加数字变化动画
        pcCounter.style.animation = 'pulse 1s ease-in-out';
        setTimeout(() => {
            pcCounter.style.animation = '';
        }, 1000);
        
        this.showMessage('程序计数器更新，指向下一条指令');
        this.showNotification(`程序计数器更新为 ${newValue}`, 'success');
    }
    
    createObject(region, name) {
        const container = this.getContainerByRegion(region);
        if (!container) return;
        
        const objectId = 'obj_' + this.objectCounter++;
        const object = document.createElement('div');
        object.id = objectId;
        object.className = `object ${region}`;
        object.textContent = name;
        object.setAttribute('data-region', region);
        object.setAttribute('data-name', name);
        
        container.appendChild(object);
        
        this.objects.push({
            id: objectId,
            name: name,
            region: region,
            element: object,
            size: Math.random() * 10 + 5,
            age: 0
        });
        
        this.updateMemoryUsage(region, this.objects[this.objects.length - 1].size);
        
        // 添加创建动画
        object.style.transform = 'scale(0)';
        object.style.opacity = '0';
        setTimeout(() => {
            object.style.transition = 'all 0.5s ease-out';
            object.style.transform = 'scale(1)';
            object.style.opacity = '1';
        }, 100);
        
        // 添加持续动画
        setTimeout(() => {
            object.style.animation = 'pulse 2s infinite';
        }, 600);
        
        // 添加点击事件
        object.addEventListener('click', () => {
            this.showObjectInfo(objectId, region);
        });
        
        // 检查内存是否不足
        this.checkMemoryPressure(region);
    }
    
    moveObjectsBetweenRegions(fromRegion, toRegion) {
        const objectsToMove = this.objects.filter(obj => obj.region === fromRegion);
        const fromContainer = this.getContainerByRegion(fromRegion);
        const toContainer = this.getContainerByRegion(toRegion);
        
        if (!fromContainer || !toContainer || objectsToMove.length === 0) return;
        
        objectsToMove.forEach((obj, index) => {
            setTimeout(() => {
                // 创建流转可视化
                this.createFlowVisualization(fromRegion, toRegion, obj.name);
                
                // 移动对象
                const objectElement = document.getElementById(obj.id);
                if (objectElement) {
                    objectElement.style.transition = 'all 1s ease-in-out';
                    objectElement.style.transform = 'scale(0.8)';
                    objectElement.style.opacity = '0.5';
                    
                    setTimeout(() => {
                        fromContainer.removeChild(objectElement);
                        objectElement.className = `object ${toRegion}`;
                        objectElement.setAttribute('data-region', toRegion);
                        toContainer.appendChild(objectElement);
                        
                        setTimeout(() => {
                            objectElement.style.transform = 'scale(1)';
                            objectElement.style.opacity = '1';
                        }, 100);
                    }, 500);
                    
                    // 更新内存使用统计
                    this.releaseMemoryUsage(fromRegion, obj.size);
                    this.updateMemoryUsage(toRegion, obj.size);
                    
                    obj.region = toRegion;
                    obj.age++;
                }
            }, index * 400);
        });
    }
    
    createFlowVisualization(fromRegion, toRegion, objectName) {
        const svg = document.getElementById('objectFlow');
        const svgWidth = svg.clientWidth;
        const svgHeight = svg.clientHeight;
        
        // 流程图布局 - 水平排列内存区域节点
        const regionNodes = {
            eden: { name: 'Eden', x: svgWidth * 0.15, y: svgHeight * 0.5, color: '#4ecdc4' },
            survivor0: { name: 'S0', x: svgWidth * 0.35, y: svgHeight * 0.5, color: '#43e97b' },
            survivor1: { name: 'S1', x: svgWidth * 0.55, y: svgHeight * 0.5, color: '#38f9d7' },
            old: { name: 'Old', x: svgWidth * 0.75, y: svgHeight * 0.5, color: '#fa709a' }
        };
        
        const fromNode = regionNodes[fromRegion] || regionNodes.eden;
        const toNode = regionNodes[toRegion] || regionNodes.old;
        
        // 清除现有内容，创建流程图
        this.clearFlowVisualization();
        
        // 创建内存区域节点
        Object.keys(regionNodes).forEach(key => {
            const node = regionNodes[key];
            
            // 创建节点圆形
            const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            circle.setAttribute('cx', node.x);
            circle.setAttribute('cy', node.y);
            circle.setAttribute('r', '12');
            circle.setAttribute('fill', node.color);
            circle.setAttribute('fill-opacity', '0.3');
            circle.setAttribute('stroke', node.color);
            circle.setAttribute('stroke-width', '2');
            
            // 创建节点标签
            const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            label.setAttribute('x', node.x);
            label.setAttribute('y', node.y + 4);
            label.setAttribute('text-anchor', 'middle');
            label.setAttribute('fill', '#ffffff');
            label.setAttribute('font-size', '9');
            label.setAttribute('font-weight', 'bold');
            label.setAttribute('font-family', 'Roboto Mono');
            label.textContent = node.name;
            
            svg.appendChild(circle);
            svg.appendChild(label);
        });
        
        // 创建流转箭头
        const flowArrow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        const pathData = `M${fromNode.x + 12},${fromNode.y} L${toNode.x - 12},${toNode.y}`;
        
        flowArrow.setAttribute('d', pathData);
        flowArrow.setAttribute('stroke', '#00ffff');
        flowArrow.setAttribute('stroke-width', '2');
        flowArrow.setAttribute('stroke-opacity', '0.8');
        flowArrow.setAttribute('fill', 'none');
        flowArrow.setAttribute('stroke-dasharray', '8,4');
        
        svg.appendChild(flowArrow);
        
        // 添加箭头标记
        const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
        marker.setAttribute('id', `arrowhead-${fromRegion}-${toRegion}`);
        marker.setAttribute('markerWidth', '10');
        marker.setAttribute('markerHeight', '6');
        marker.setAttribute('refX', '8');
        marker.setAttribute('refY', '3');
        marker.setAttribute('orient', 'auto');
        
        const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        polygon.setAttribute('points', '0 0, 10 3, 0 6');
        polygon.setAttribute('fill', '#00ffff');
        
        marker.appendChild(polygon);
        svg.appendChild(marker);
        
        flowArrow.setAttribute('marker-end', `url(#arrowhead-${fromRegion}-${toRegion})`);
        
        // 添加对象标签
        const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        const textX = (fromNode.x + toNode.x) / 2;
        text.setAttribute('x', textX);
        text.setAttribute('y', fromNode.y - 15);
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('fill', '#ffffff');
        text.setAttribute('font-size', '10');
        text.setAttribute('font-weight', 'bold');
        text.setAttribute('font-family', 'Roboto Mono');
        text.textContent = `${objectName}`;
        
        svg.appendChild(text);
        
        // 添加流动动画
        flowArrow.style.animation = 'flowAnimation 1.5s ease-in-out infinite';
    }
    
    clearFlowVisualization() {
        const svg = document.getElementById('objectFlow');
        while (svg.firstChild) {
            svg.removeChild(svg.firstChild);
        }
    }
    
    getContainerByRegion(region) {
        const containerMap = {
            'eden': document.getElementById('edenContent'),
            'survivor0': document.getElementById('survivor0Content'),
            'survivor1': document.getElementById('survivor1Content'),
            'old': document.getElementById('oldContent')
        };
        return containerMap[region];
    }
    
    performMinorGC() {
        this.highlightRegion('heapArea');
        this.showGCLog('Minor GC开始', '年轻代垃圾回收开始');
        this.showNotification('Minor GC开始', 'warning');
        
        // 创建GC动画效果
        this.highlightGCRegion('heapArea', '#ffc107');
        
        setTimeout(() => {
            // 模拟GC过程
            const edenObjects = this.objects.filter(obj => obj.region === 'eden');
            const survivor0Objects = this.objects.filter(obj => obj.region === 'survivor0');
            
            // Eden区对象移动到Survivor 0区
            edenObjects.forEach((obj, index) => {
                setTimeout(() => {
                    this.moveObject(obj, 'survivor0');
                }, index * 300);
            });
            
            // Survivor 0区对象移动到Survivor 1区
            survivor0Objects.forEach((obj, index) => {
                setTimeout(() => {
                    this.moveObject(obj, 'survivor1');
                }, (edenObjects.length + index) * 300);
            });
            
            setTimeout(() => {
                this.removeGCHighlight();
                this.showGCLog('Minor GC完成', '年轻代垃圾回收完成');
                this.showNotification('Minor GC完成', 'success');
            }, (edenObjects.length + survivor0Objects.length) * 300 + 1000);
            
        }, 1000);
    }
    
    performFullGC() {
        this.highlightRegion('heapArea');
        this.showGCLog('Full GC开始', '全局垃圾回收开始');
        this.showNotification('Full GC开始', 'danger');
        
        // 创建GC动画效果
        this.highlightGCRegion('heapArea', '#dc3545');
        
        setTimeout(() => {
            // 清理所有对象
            const allObjects = this.objects.filter(obj => ['eden', 'survivor0', 'survivor1', 'old'].includes(obj.region));
            
            allObjects.forEach((obj, index) => {
                setTimeout(() => {
                    this.removeObject(obj);
                }, index * 200);
            });
            
            setTimeout(() => {
                this.removeGCHighlight();
                this.showGCLog('Full GC完成', '全局垃圾回收完成');
                this.showNotification('Full GC完成', 'success');
                this.updateMemoryStats();
            }, allObjects.length * 200 + 1500);
            
        }, 1000);
    }
    
    moveObject(obj, newRegion) {
        const oldContainer = this.getContainerByRegion(obj.region);
        const newContainer = this.getContainerByRegion(newRegion);
        
        if (!oldContainer || !newContainer) return;
        
        const objectElement = document.getElementById(obj.id);
        if (objectElement) {
            objectElement.style.transition = 'all 0.8s ease-in-out';
            objectElement.style.transform = 'scale(0.8)';
            objectElement.style.opacity = '0.5';
            
            setTimeout(() => {
                oldContainer.removeChild(objectElement);
                objectElement.className = `object ${newRegion}`;
                objectElement.setAttribute('data-region', newRegion);
                newContainer.appendChild(objectElement);
                
                setTimeout(() => {
                    objectElement.style.transform = 'scale(1)';
                    objectElement.style.opacity = '1';
                }, 100);
            }, 400);
            
            // 更新内存使用统计
            this.releaseMemoryUsage(obj.region, obj.size);
            this.updateMemoryUsage(newRegion, obj.size);
            
            obj.region = newRegion;
        }
    }
    
    removeObject(obj) {
        const container = this.getContainerByRegion(obj.region);
        if (!container) return;
        
        const objectElement = document.getElementById(obj.id);
        if (objectElement) {
            objectElement.style.transition = 'all 0.8s ease-out';
            objectElement.style.transform = 'scale(0)';
            objectElement.style.opacity = '0';
            
            setTimeout(() => {
                container.removeChild(objectElement);
                this.objects = this.objects.filter(o => o.id !== obj.id);
                this.releaseMemoryUsage(obj.region, obj.size);
            }, 800);
        }
    }
    
    removeObjects(region) {
        const objectsToRemove = this.objects.filter(obj => !region || obj.region === region);
        
        objectsToRemove.forEach(obj => {
            const container = this.getContainerByRegion(obj.region);
            if (container) {
                const objectElement = document.getElementById(obj.id);
                if (objectElement) {
                    objectElement.remove();
                }
            }
            this.releaseMemoryUsage(obj.region, obj.size);
        });
        
        if (region) {
            this.objects = this.objects.filter(obj => obj.region !== region);
        } else {
            this.objects = [];
            Object.keys(this.memoryStats).forEach(reg => {
                this.memoryStats[reg].used = 0;
            });
        }
    }
    
    clearObjects() {
        this.objects.forEach(obj => {
            const objectElement = document.getElementById(obj.id);
            if (objectElement) {
                objectElement.remove();
            }
        });
        this.objects = [];
        
        Object.keys(this.memoryStats).forEach(reg => {
            this.memoryStats[reg].used = 0;
        });
    }
    
    updateMemoryUsage(region, size) {
        if (this.memoryStats[region]) {
            this.memoryStats[region].used += size;
            this.updateMemoryStats();
        }
    }
    
    releaseMemoryUsage(region, size) {
        if (this.memoryStats[region]) {
            this.memoryStats[region].used = Math.max(0, this.memoryStats[region].used - size);
            this.updateMemoryStats();
        }
    }
    
    updateMemoryStats() {
        const regions = ['eden', 'survivor0', 'survivor1', 'old'];
        
        regions.forEach(region => {
            const stats = this.memoryStats[region];
            if (stats) {
                const usagePercent = Math.round((stats.used / stats.capacity) * 100);
                document.getElementById(`${region}Usage`).textContent = `${usagePercent}%`;
                
                // 根据使用率更新状态指示器
                this.updateRegionStatus(region, usagePercent);
            }
        });
    }
    
    updateRegionStatus(region, usagePercent) {
        let statusElement;
        switch(region) {
            case 'eden':
                statusElement = document.querySelector('.eden .status-indicator');
                break;
            case 'survivor0':
                statusElement = document.querySelector('.survivor0 .status-indicator');
                break;
            case 'survivor1':
                statusElement = document.querySelector('.survivor1 .status-indicator');
                break;
            case 'old':
                statusElement = document.querySelector('.old-generation .status-indicator');
                break;
        }
        
        if (statusElement) {
            statusElement.className = 'status-indicator';
            if (usagePercent > 80) {
                statusElement.classList.add('danger');
            } else if (usagePercent > 50) {
                statusElement.classList.add('warning');
            } else {
                statusElement.classList.add('normal');
            }
        }
    }
    
    checkMemoryPressure(region) {
        const stats = this.memoryStats[region];
        if (!stats) return;
        
        const usagePercent = (stats.used / stats.capacity) * 100;
        
        if (usagePercent > 80) {
            this.showMemoryWarning(region, usagePercent);
        }
    }
    
    showMemoryWarning(region, usagePercent) {
        const regionNames = {
            'eden': 'Eden区',
            'survivor0': 'Survivor 0区',
            'survivor1': 'Survivor 1区',
            'old': '老年代',
            'stack': '虚拟机栈',
            'native': '本地方法栈'
        };
        
        const warning = `${regionNames[region]}内存使用过高: ${usagePercent.toFixed(1)}%，即将触发垃圾回收！`;
        this.showMessage(warning);
        this.showNotification(warning, 'warning');
    }
    
    showGCLog(title, message) {
        const timestamp = new Date().toLocaleTimeString();
        const log = `[${timestamp}] ${title}: ${message}`;
        console.log(log);
        
        const statusBar = document.getElementById('status');
        const description = document.getElementById('currentDescription');
        
        statusBar.textContent = title;
        description.textContent = message;
    }
    
    highlightGCRegion(regionId, color) {
        const region = document.getElementById(regionId);
        if (region) {
            region.style.animation = `pulse 1s ease-in-out infinite`;
            region.style.filter = `drop-shadow(0 0 20px ${color})`;
        }
    }
    
    removeGCHighlight() {
        document.querySelectorAll('.memory-region').forEach(region => {
            region.style.animation = '';
            region.style.filter = '';
        });
    }
    
    highlightRegion(regionId) {
        this.removeAllHighlights();
        const region = document.getElementById(regionId);
        if (region) {
            region.classList.add('highlight');
        }
    }
    
    removeAllHighlights() {
        document.querySelectorAll('.memory-region').forEach(region => {
            region.classList.remove('highlight');
        });
    }
    
    filterMemoryRegions(type) {
        document.querySelectorAll('.memory-region').forEach(region => {
            if (type === 'all') {
                region.style.display = 'block';
            } else {
                const regionMap = {
                    'heap': 'heapArea',
                    'method': 'methodArea',
                    'stack': 'stackArea',
                    'native': 'nativeArea',
                    'pc': 'pcArea'
                };
                region.style.display = region.id === regionMap[type] ? 'block' : 'none';
            }
        });
    }
    
    updateStatus(status) {
        document.getElementById('status').textContent = status;
    }
    
    updateStepCounter() {
        document.getElementById('stepCounter').textContent = `步骤: ${this.currentStep}`;
    }
    
    updateDescription() {
        if (this.currentStep < this.steps.length) {
            document.getElementById('currentDescription').textContent = this.steps[this.currentStep].description;
        } else {
            document.getElementById('currentDescription').textContent = '演示完成！您已经了解了JVM内存模型的基本工作原理。';
        }
    }
    
    showMessage(message) {
        console.log(message);
    }
    
    showObjectInfo(objectId, region) {
        const regionNames = {
            'eden': 'Eden区',
            'survivor0': 'Survivor 0区',
            'survivor1': 'Survivor 1区',
            'old': '老年代',
            'stack': '虚拟机栈',
            'native': '本地方法栈',
            'unknown': '未知区域'
        };
        
        const object = this.objects.find(obj => obj.id === objectId);
        if (!object) {
            this.createInfoPopup('未找到对象信息');
            return;
        }
        
        const regionName = regionNames[region] || '未知区域';
        
        const info = `对象信息:\n名称: ${object.name}\n所在区域: ${regionName}\n年龄: ${object.age}\n创建时间: ${new Date().toLocaleTimeString()}`;
        
        this.createInfoPopup(info);
    }
    
    showRegionInfo(regionId) {
        const regionNames = {
            'methodArea': '方法区',
            'heapArea': '堆内存',
            'stackArea': '虚拟机栈',
            'nativeArea': '本地方法栈',
            'pcArea': '程序计数器',
            'shared': '线程共享区域',
            'private': '线程私有区域',
            'edenRegion': 'Eden区',
            'survivor0Region': 'Survivor 0区',
            'survivor1Region': 'Survivor 1区',
            'oldGeneration': '老年代',
            'oldContent': '老年代'
        };
        
        const regionDescription = {
            'methodArea': '存储类信息、常量、静态变量、JIT编译后的代码等',
            'heapArea': '存储对象实例，垃圾收集器的主要工作区域',
            'stackArea': '存储栈帧，每个方法调用创建一个栈帧',
            'nativeArea': '支持本地方法执行，服务于JNI调用',
            'pcArea': '记录当前线程执行位置，字节码指令地址',
            'shared': '所有线程共同访问的内存区域，包括方法区和堆内存。生命周期与JVM一致，存放类信息、常量、静态变量、对象实例等。',
            'private': '每个线程独立拥有的内存区域，包括虚拟机栈、本地方法栈和程序计数器。线程创建时创建，线程结束时销毁，保证线程隔离性。',
            'edenRegion': 'Eden区是年轻代的主要区域，新创建的对象首先分配到这里。占年轻代80%的空间，是对象创建的主要场所。',
            'survivor0Region': 'Survivor 0区是年轻代的幸存者区域，存放经过第一次Minor GC后仍然存活的对象。占年轻代10%的空间。',
            'survivor1Region': 'Survivor 1区与Survivor 0区交替使用，存放从另一个Survivor区转移过来的对象。占年轻代10%的空间。',
            'oldGeneration': '老年代存放长期存活的对象，当对象在Survivor区经历多次GC后仍然存活，会晋升到老年代。老年代的GC频率较低但耗时较长。',
            'oldContent': '老年代存放长期存活的对象，当对象在Survivor区经历多次GC后仍然存活，会晋升到老年代。老年代的GC频率较低但耗时较长。'
        };
        
        const regionName = regionNames[regionId] || '未知区域';
        const description = regionDescription[regionId] || '无描述';
        
        const info = `${regionName}\n\n${description}`;
        
        this.createInfoPopup(info);
    }
    
    createInfoPopup(content) {
        // 如果已有弹窗，先关闭它
        if (this.currentPopup) {
            this.currentPopup.remove();
            this.currentPopup = null;
        }
        
        const popup = document.createElement('div');
        popup.className = 'info-popup';
        popup.innerHTML = `
            <div class="popup-content">
                <div class="popup-header">
                    <h4>详细信息</h4>
                    <button class="close-btn">&times;</button>
                </div>
                <div class="popup-body">
                    <pre>${content}</pre>
                </div>
            </div>
        `;
        
        document.body.appendChild(popup);
        this.currentPopup = popup;
        
        popup.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: var(--bg-medium);
            border-radius: 10px;
            box-shadow: 0 10px 30px rgba(0,0,0,0.5);
            z-index: 1000;
            max-width: 400px;
            width: 90%;
            opacity: 0;
            border: 1px solid var(--primary-color);
        `;
        
        // 添加淡入动画，不影响居中位置
        setTimeout(() => {
            popup.style.transition = 'opacity 0.3s ease-out';
            popup.style.opacity = '1';
        }, 10);
        
        // 设置弹窗内容样式
        const popupContent = popup.querySelector('.popup-content');
        popupContent.style.cssText = `
            padding: 0;
            border-radius: 10px;
            overflow: hidden;
        `;
        
        const popupHeader = popup.querySelector('.popup-header');
        popupHeader.style.cssText = `
            background: linear-gradient(135deg, var(--primary-color), var(--primary-dark));
            color: var(--bg-dark);
            padding: 12px 15px;
            display: flex;
            justify-content: space-between;
            align-items: center;
        `;
        
        const popupTitle = popup.querySelector('h4');
        popupTitle.style.cssText = `
            margin: 0;
            font-family: var(--font-display);
            font-size: 1.1em;
            font-weight: bold;
        `;
        
        const popupBody = popup.querySelector('.popup-body');
        popupBody.style.cssText = `
            padding: 15px;
            max-height: 300px;
            overflow-y: auto;
        `;
        
        const popupText = popup.querySelector('pre');
        popupText.style.cssText = `
            margin: 0;
            font-family: var(--font-mono);
            font-size: 14px;
            line-height: 1.5;
            color: var(--text-primary);
            white-space: pre-wrap;
            word-wrap: break-word;
        `;
        
        const closeBtn = popup.querySelector('.close-btn');
        closeBtn.style.cssText = `
            background: none;
            border: none;
            font-size: 20px;
            cursor: pointer;
            color: var(--bg-dark);
            padding: 0;
            width: 24px;
            height: 24px;
            display: flex;
            align-items: center;
            justify-content: center;
            border-radius: 50%;
            transition: all 0.3s ease;
        `;
        
        closeBtn.addEventListener('click', () => {
            popup.remove();
            this.currentPopup = null;
        });
        
        closeBtn.addEventListener('mouseenter', () => {
            closeBtn.style.background = 'rgba(255, 255, 255, 0.2)';
        });
        
        closeBtn.addEventListener('mouseleave', () => {
            closeBtn.style.background = 'none';
        });
        
        popup.addEventListener('click', (e) => {
            if (e.target === popup) {
                popup.remove();
                this.currentPopup = null;
            }
        });
    }
    

    
    showNotification(message, type = 'info') {
        // 添加到控制台日志
        this.addConsoleLog(message, type);
    }
    
    addConsoleLog(message, type = 'info') {
        const consoleLog = document.getElementById('consoleLog');
        if (!consoleLog) return;
        
        const logEntry = document.createElement('div');
        logEntry.className = `log-entry ${type}`;
        logEntry.textContent = message;
        
        consoleLog.appendChild(logEntry);
        
        // 滚动到底部
        consoleLog.scrollTop = consoleLog.scrollHeight;
    }
    
    showHelp() {
        const modal = document.getElementById('helpModal');
        modal.style.display = 'block';
    }
    
    hideHelp() {
        const modal = document.getElementById('helpModal');
        modal.style.display = 'none';
    }
}

// 页面加载完成后初始化
document.addEventListener('DOMContentLoaded', () => {
    new JVMMemoryModel();
});
